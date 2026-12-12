# Decision log — rounds 1975–2086 (2026-12-07 to 2026-12-08)

Archived verbatim from [decisions.md](../decisions.md) at r2234 (rule 7: the living log is
append-only, older entries move here unchanged; only relative links were re-pointed one directory
up). Covers the chargen frame through the campaign-exit move into the engine (r2086). The next entry is r2087.

## 2026-12-07 — the chargen frame that fifteen windows import (r1975)

`iwd2/CharOverview.py` (315 lines) is the character-generation frame: `UpdateOverview` builds GUICG
window 0, lights exactly the step just completed, sets up the five persistent buttons with their
per-step exceptions and then writes the running description that every later page appends to. Fifteen
of the remaining windows import it — the whole chargen family plus Enemy, CSound and ImportFile — so it
was ported before any of them, which is the ordering the r1974 scan produced.

The laws worth naming, all pinned: only step `CurrentStep - 1` is live and default (`:68–71`), the
description pane doubles as the window's event proxy (`:127`), `Start` becomes `Cancel` with text 13727
on the first step (`:114`), `Back` is off on the first step and Escape-keyed afterwards (`:102–104`),
`Next` only appears on step 9 (`:108`), `NextPress` walks the step list and step 2 goes back to `CharGen`
rather than `CharGen1` (`:312`), and `CancelPress` deletes the half-built character by re-creating the
slot with the high bit set (`:266`).

Two structural notes. The description half of `UpdateOverview` is a named local
(`appendOverviewDetails`) so the button law and the text law can be pinned separately — same function,
same order, upstream keeps it inline. And the Bio button's handler is `CharGen9.BioPress` (`:92`), which
cannot be imported because that window is not ported: the port logs the gap (rule 12, marked port
addition) instead of leaving a button that silently does nothing. `CharGen9` is the next window on the
chargen path.

**Ported count for item 5: 10 of 42** (the frame is not a window; the count covers the windows). Pinned
by `r1975-iwd2-charoverview.test.js` (11).

## 2026-12-07 — the save and resistance half of IWD2's level-up core (r1976)

`CharGen9.NextPress` finalises a character and calls four things that were not ported yet:
`IDLUCommon.Levels` (the eleven class-level stats, `:22–24`), `AddResistances` (`:26–38`,
`clssrsmd`/`racersmd`), `GetRace` (`:41–46`) and `SetupSavingThrows` (`:48–93`). They land here so the
window can follow, and they are the last of that file's chargen half — only `LearnAnySpells` (level-up
only) remains.

Two laws are worth stating because both are easy to "fix" into a bug. `AddResistances` adds a table
row to the **base** stat (`GetPlayerStat(..., 1)`), so calling it twice adds twice — that is upstream's
behaviour and the port keeps it. `SetupSavingThrows` writes the class table's _absolute_ values as a
**difference against the previous row** (`:82–93`), precisely so permanent effects layered on the base
save are not obliterated; the racial `SAVERACE` row is a straight write and only during chargen
(`:56–63`). Both are pinned.

`GetRace` packs a subrace into the race id with `Race << 16 | Subrace` (`:45`) — the same packing the
race/racetext lookup then unpacks — and the pin covers that arithmetic rather than just the simple case.

**Item 5 ordering:** `iwd2/CharGen9` is now the next unblocked window. Pinned by
`r1976-idlu-saves-resists.test.js` (5).

## 2026-12-07 — IWD2's last chargen page, and the global-id law for the bindings (r1977)

`iwd2/CharGen9.py` is the page that actually finishes a character: resistances, the race flags/AC/innates,
the saving throws, toughness hit points, the starting staff, reputation, gold, portraits, the class level,
starting xp and the biography, then `SPPartyFormation`. Porting it meant walking the whole finalisation
chain, and that walk found two silent-null families in what r1975/r1976 had just added (found-issues
FA-1/FA-2) — both fixed here, because a chargen page on top of them would have produced a character with
no race, no resistances and zero stats, silently.

**The global-id law.** Upstream's `GemRB.*` bindings take a _global id_ and resolve it themselves
(`GET_ACTOR_GLOBAL`, GUIScript.cpp:1180–1200); the port's camelCase seams take an actor. Where a binding
was a plain alias (`GetPlayerStat`, `SetPlayerStat`, `CreateItem`, `FillPlayerInfo`,
`SetEquippedQuickSlot`, `ChargeSpells`, `RemoveSpell`), a script calling it with `GemRB.GetVar("Slot")` —
which is what every iwd2 chargen script does — got a phantom 0 or a `TypeError`. The bindings now resolve
through `actorOf`, so both spellings work, and **that is the law for the binding table: resolve the id at
the binding, never in the script.**

`actorOf` itself now passes a live actor through unchanged. That is a port addition (upstream only ever
sees ints), but the port's own modules hold actors and call the same seams (`CharGenCommon.setPlayerStat`),
and `undefined > 1000` quietly sent them to `game.findPC` as if they were slot numbers.

**Two order-dependent details in `NextPress`** are worth stating because tidying them changes the result:
the hit points are _set_ to `HasFeat(Toughness) * 3` **before** `SetupHP` layers the class hit dice on top
(`:169–173`), and the class level is written twice — base 0 then derived 1 (`:219–221`) — so the class
`pcf` effects re-apply; that double write is why `GUICommon.ResolveClassAbilities` needs no port at all.

**`CharOverview` ↔ `CharGen9`** are mutually recursive upstream (`import CharGen9` inside the function at
`:92`/`:259`). The port uses static imports, which is the same cycle resolved at module link time; both
sides only touch the binding inside a function body.

**Item 5 ordering:** `iwd2/GUIREC` (1495 lines, blocks `SPPartyFormation` and the record panes) is the
next block; `CharOverview`'s PCStats pane and the remaining overlays follow. Pinned by
`r1977-iwd2-chargen9.test.js` (11).

## 2026-12-07 — IWD2's eight chargen step pages (r1978)

With `CharOverview` (r1975) and `CharGen9` (r1977) in place, the pages between them are thin, so they
land as one round: `CharGen.py` … `CharGen8.py`, 10–38 lines each, each its own file because each is its
own GemRB module. Walking them in `STEPS` order is now a complete flow — gender, race, class/kit,
alignment, the rolled abilities, the hated race, appearance, name, then the finalisation.

Three details worth keeping: `CharGen.py` builds `charbase` with `slot | 0x8000` (CreatePlayer's
used-by-chargen bit, the same one CancelPress uses to delete a slot); `CharGen3.py` keeps the base race in
`IE_RACE` and only the _low byte_ of the subrace in `IE_SUBRACE`, which is exactly the half `GetRace`
packs back (`IDLUCommon.py:41–46`); and `CharGen4.py` writes the kit's `CLASSID` (not the row number),
then zeroes every class level and sets this class's to 1 — upstream's comment says that only works for a
first-level character, and the port keeps the restriction instead of inventing a general path.

The `Ability <i>` variables are written onto the actor here rather than at roll time because "the feat
code will work" only once the stats exist (`CharGen6.py:11`); an unset ability is take as 0, matching
Python's `SetPlayerStat(…, None)`.

Pinned by `r1978-iwd2-chargen-steps.test.js` (7).

## 2026-12-07 — the record sheet starts with its window-free core (r1979, GUIREC slice 1)

`iwd2/GUIREC.py` is 1495 lines and gates `SPPartyFormation` and every record pane, so it lands in slices.
Slice 1 is the part the painters are built on and the part that can be pinned without a window: `Exportable`,
`GetECL`, `GetNextLevelExp`, `GetBonusSpells`, `HasClassFeatures`, `GetFavoredClass`,
`DisplayFavouredEnemy`, `DisplaySavingThrows`, and the text builders (`DelimitedText`,
`DelimitedStrRefs`, `PlusMinusStat`, `AddIndent`, `GNZS`, `ColorDiff`/`ColorDiff2`). The `[p]…[/p]` markup
those build is the record's whole text area, so getting the helpers exact matters more than any pane.

Two traps, both now in the code as comments. `GetBonusSpells` reads `clskills.2da`'s `CASTING` cell with
**no type argument**: it holds a stat _id_ (`core/CharGen.js` reads the same cell with
`queryFieldSigned`), not a stat name — reading it as `GTV.STR` yields a string that every stat read answers
0 for, and the entire bonus-spell page silently empties. And `GetNextLevelExp`'s bound is
`NextLevel.GetColumnCount(4)`, which is _row 4's_ width (`2DAImporter.cpp:93–98`), not the table's row
count: `xplevel.2da` is classes × levels, with row 4 the one whose width equals the level count.

`getRaceRowName` gained an `svc` parameter for its IWD2 branch (r1977) and `GetECL` is the first caller
that needs it, since IWD2's `RaceData` **is** `racetext` (`CommonTables.py:50–51`) — the ECL column lives in
the race text table, not in a separate `racedata.2da`.

Pinned by `r1979-iwd2-guirec-core.test.js` (13). Next slice: `InitRecordsWindow` + the general page.

## 2026-12-07 — the record window's furniture and the miscellaneous page (r1980, GUIREC slice 2)

`InitRecordsWindow` plus `DisplayMisc`. The first is pure wiring — the locked portrait icon, information /
biography / export / customize, the four page radio buttons and level up — and it is written against the
**upstream-named** control bindings (`Control_SetText`, `Control_SetVarAssoc`, `Button_SetState`,
`View_SetFlags`, `View_SetTooltip`), all of which already existed: a strref goes straight into
`Control_SetText`, and `View_SetTooltip` keeps upstream's law that a number is a strref while a string is
literal text. `SetVarAssoc` needed nothing new either — `Control::BindDictVariable` was ported with the
control, so `SelectWindow` = 1–4 falls out of the engine, not out of the script.

`DisplayMisc` is the page that reads `PCStats`: the favourites, the most powerful vanquished, the party
share of the kill totals, and the "time spent" line, which goes through `setCurrentDateTokens` — the third
caller of that helper, and the one that proved its `(stats, game, time, getString)` shape is right for the
iwd2 side too (`svc.time ?? game.time`).

The three parts that are still slices — `OpenHelpWindow`, `OpenLevelUpWindow` and `UpdateRecordsWindow` —
are **named, logged gaps** so the buttons are wired and pressing one says which slice owns it (rule 12);
the test asserts those exact lines.

Pinned by `r1980-iwd2-guirec-window.test.js` (6). Next slice: `UpdateRecordsWindow` and the general page,
which is where the labels, the portrait and the AC/HP rows come from.

## 2026-12-07 — the record frame repaints itself (r1981, GUIREC slice 3)

`UpdateRecordsWindow` and `DisplayCommon`. This is the frame every page hangs on: the name, the portrait,
AC and the hit-point pair (each with its tooltip strref), the level-up button's availability, the six ability
scores with their difference against the **base** stat, the six bonuses from `GetAbilityBonus`, then the
shared text area — emptied, coloured `ColorWhitish` at `TA_COLOR_INITIALS` and installed as the window's
event proxy — and finally the page the `SelectWindow` radio chose (`:1027–1036`).

Two details that decide correctness. The level-up button compares `GetNextLevelExp(levelsum, GetECL(pc))`
against `IE_XP` (`:930–934`), i.e. it reuses the two helpers from slice 1 — which is why those landed first.
And the score labels take `ColorDiff2` (yellow only when the score differs from its base) while the bonus
labels take `ColorDiff` (green up, red down, white level): the two colour helpers are not interchangeable,
and swapping them would paint every score yellow for everyone.

`DisplayCommon` is the pair of rows no page can omit: the race title via `GetActorRaceTitle` and the export
button's enabled state via `Exportable`.

`DisplayGeneral`, `DisplayWeapons` and `DisplaySkills` stay named gaps for now, so `SelectWindow` 1–3 says
which painter is missing instead of blanking the page (rule 12); page 4 (`DisplayMisc`, r1980) already
paints.

Pinned by `r1981-iwd2-guirec-frame.test.js` (6). Next slice: `DisplayGeneral` (267–480) — levels, xp,
states, modal feats, race/alignment, saves, class features, favoured enemies, bonus spells, resistances and
damage reduction.

## 2026-12-08 — the general record page (r1982, GUIREC slice 4)

`DisplayGeneral` (GUIREC.py:267–480) is the biggest painter in GUIREC and the one a player sees first:
the level block, the effective character level, the favoured class, xp and the next level, the
multiclassing penalty, the active states, the modal feat, race, alignment, saves, class features, the
ranger's favoured enemies, the bonus-spell matrix, the weight/hit-point bonuses, the fourteen resistances
and the damage reduction.

Three things needed a decision rather than a transcription:

- **The modal-feat stats are EXTRASETTINGS ids.** `IE_EXPERTISE … IE_RAPID_SHOT` are
  `EXTRASETTINGS + 3…7` (`ie_stats.py:367–371`) — they live in `PCStats.ExtraSettings`, not in the
  ordinary stat space, which is also where `Actor` reads them for the modal penalties. Writing them as
  plain stat constants would have read zero for everyone.
- **The state run is characters, not ints.** `PCStats.getStateString()` returns raw characters whose code
  is `state + 66` (PCStatStruct.cpp), which Python 2 iterated as ints; the port maps `charCodeAt(0) - 66`
  and then reads `statdesc`'s `DESCRIPTION` cell as a strref. The same trap was already documented for
  bg2's `GetEffectIcons`.
- **Damage reduction prints "what bypasses it".** The loop walks enchantments 5→0 and prints
  `enchantment + 1` (`:477–482`), so the +10 entry is only a baseline to subtract (`mod`) — printing the
  raw index would shift every row by one and show a `+11`.

`getFavoredClass` is the other subtlety: the race row's `FAVORED_CLASS` cell packs the male nibble low and
everyone else's in the second byte, and `-1` means "the highest class".

Pinned by `r1982-iwd2-guirec-general.test.js` (7). Remaining GUIREC slices: `DisplayWeapons`, `DisplaySkills`,
the help window and the level-up windows.

## 2026-12-07 — the weapons page (r1983, GUIREC slice 5)

`DisplayWeapons` (GUIREC.py:669–808) is the record's combat page: the attack chain for each hand, the
number of attacks, the armour class with every component, the four class AC modifiers, arcane spell
failure and the weapon statistics. It drags three helpers with it — `CascadeToHit` (:490–507),
`ToHitOfHand` (:508–555) and `WeaponOfHand` (:556–668).

The decisions worth recording:

- **`flags & 15 == 2` is `(flags & 15) === 2`.** The Python mixes the C-style style mask with Python's
  comparison precedence; both readings agree here, but the port states the mask explicitly and keeps
  upstream's literal `15`/`2` with the comment the Python already carries (`:576`,
  `wi.wflags & WEAPON_STYLEMASK == WEAPON_RANGED`) rather than inventing named constants the script
  never had.
- **The APR is halved twice for a reason.** `GetCombatDetails` reports `GetNumberOfAttacks()`, which
  counts both hands; the main hand displays `APR//2 - 1` when dual wielding and the off hand always
  exactly one attack (`:514–521`). Rapid shot then rotates the extra attack onto the _max_ base by
  duplicating the first entry and popping the last (`:501–504`) — not by appending.
- **`str.title()` is a law, not a nicety.** The damage-type rows print `dos["TypeName"].title()`
  (`:629`); the port spells Python's title-casing out in `pythonTitleCase` instead of relying on a
  locale-dependent case helper.
- **The dict key is `NumDice`, not the C++ field.** Found here (FA-3): the port built the
  `DamageOpcodes` tuple inside `Item.getDamageOpcodesDetails`, whose struct field is `DiceThrown`
  (`Item.cpp:284`), and handed it to the report without the dict translation `GetCombatDetails`
  performs (`GUIScript.cpp:12176`). No consumer existed yet, so nothing failed loudly — the first
  reader would have printed `undefined+1d6` and `NaN-NaN`. Fixed in `getCombatDetailsReport`
  (the port of `GetCombatDetails`), leaving the Item method on the struct's own field names.
- **Python's `if combatdet:` is an emptiness test.** The report is `{}` when the hand has no hitting
  header (`CombatDetails.js`, `GUIScript.cpp:12112–12115`), and a JS object is always truthy, so the
  page tests `Object.keys(report).length`. The AC total row prints either way, exactly as upstream
  leaves it outside the guard (`:700–704`).

Pinned by `r1983-iwd2-weapons.test.js` (20). Remaining GUIREC slices: `DisplaySkills`, the help window
and the level-up windows.

## 2026-12-07 — `AddAction` is an overload set, and JS has one name (the travel-click crash)

A reported in-browser crash — `TypeError: Cannot read properties of undefined (reading '0')` at
`GameScript.js:551`, repeating every tick — came from the action queue holding **a command string** instead of
an action record. `GameScript.js:551` reads `action.objects[0]`, and a string has no `objects`.

The cause is a lost C++ overload. `Scriptable.h:356–357` declares `AddAction(std::string)` and
`AddAction(Holder<Action>)`; the string limb (`Scriptable.cpp:371–375`) is `GenerateAction(actStr)` followed by
the record limb. The port modelled only the record limb, and four GUI call sites keep upstream's literal text
(`GameControl.cpp:990` `LeaveParty()`, `:1033` `JoinParty()`, `:2093` `Dialogue([PC])`, `:2450` `NIDSpecial2()`),
so `party[0].addAction?.("NIDSpecial2()")` — the travel-region / world-map-edge click — pushed the string. The
next `ProcessActions` popped it, `ExecuteAction` threw, and because the entry had already been consumed the loop
kept running with the same poison, i.e. a crash per tick.

Two changes, both at the seam upstream resolves statically:

- **`Scriptable.addAction` resolves the overload**: a string argument routes to `addActionString`
  (`Scriptable.cpp:371–375` — `GenerateAction`, then the record limb; a missing `GenerateAction` seam logs per
  rule 12 instead of throwing). This is the one place a JS single-name method must stand in for two C++
  signatures, and it reproduces upstream's dispatch rather than inventing behaviour (rules 1, 13).
- **The four GUI limbs call `addActionString` explicitly**, which is how upstream's overload reads at the call
  site; the duck-typed `?.` guards stay, so a non-actor target still degrades to a no-op as before.

Not changed: `addActionInFront` keeps the record limb only — upstream declares no string overload for it.

Pinned by two tests in `scriptable.test.js` (the string is compiled, and a queued string no longer reaches
`ExecuteAction` as a record) and one in `gamecontrol-movement.test.js` (a travel-region click takes the string
limb). Verified on the BG2:EE disc: `addAction("NIDSpecial2()")` on a booted AR0601 party member queues action 71
with three objects and `processActions` runs clean. Row AAS-1 in
[`found-issues-archive.md`](../found-issues-archive.md).

## 2026-12-07 — the skills and feats page (r1984, GUIREC slice 6)

`DisplaySkills` (GUIREC.py:809–852) closes the record: one printer runs twice, over `skillsta`/`skills`
and over `featreq`/`feats`. The tables are split because the _stat_ and the _name_ live in different
files — `skillsta.2da` column 0 holds the stat name (`ALCHEMY`, resolved through `TranslateStat` by
`GTV_STAT`), `skills.2da` column 1 the name strref and column 3 the `UNTRAINED` flag.

The three row shapes are the whole page, and they are not interchangeable (`:833–837`):

- trained (or `UNTRAINED` 0) with a positive base → `value (base)`;
- untrained, modified value still equal to the base and positive → the bare `value` (a skill nobody has
  spent points on must not read as `0 (0)`);
- anything whose value is zero and whose base is zero → no row at all.

Feats have no base: a taken feat prints its stat as the level when its `featreq` row carries one (the
modal feats do, through `EXTRASETTINGS`), and its bare name otherwise. Rows are sorted by name, matching
Python's tuple sort — the second element is a number for feats and a string for skills, which Python
itself could only have compared when the names tie, and they do not.

A missing table is reported by name and the half is skipped (rule 12); upstream would raise out of
`GemRB.LoadTable`'s `None` on the first `getRowCount` and lose the whole page.

Pinned by `r1984-iwd2-skills.test.js` (5): the three skill shapes, the hidden zero rows, the feat
stat/level and bare-name forms, the name sort, and the missing-table report. This completes the four
record pages; the remaining GUIREC limbs are the help window and the level-up windows.

## 2026-12-07 — the in-game help pane (r1985, GUIREC slice 7)

`CloseHelpWindow`/`OpenHelpWindow`/`UpdateHelpWindow`/`RefreshHelpWindow` (GUIREC.py:1035–1151) are the
record's Information button: window 57 of the GUIREC pack, eleven topic buttons whose titles come from
`topics.2da`, a scrollbar over the chosen topic's description table, and a text area for the description.

Four things the Python does that a transcription would get wrong:

- **The topic list hides by locking, not by hiding.** An empty `TITLE` cell keeps the control in the
  window but sets `IE_GUI_BUTTON_DISABLED` and clears its label (`:1069–1070`) — the pane's geometry is
  authored, so the rows cannot simply be skipped.
- **`START_ROW` is a signed hint, not an index.** A negative value is a count from the end
  (`-startrow - 10`, `:1110`); a non-negative one positions the scrollbar that many rows from the
  table's bottom (`rows - 10 - startrow`, `:1113`), clamped at zero. Reading it as a plain first-row
  index lands the pane in the wrong place for every topic but the first.
- **Upstream can leave `i` unbound** when a topic has no description table _and_ a non-negative
  `START_ROW`: the Python's `i` is only assigned inside `if DescTable`, and the following
  `if i < 0` then raises `NameError`. The port logs the topic and starts at the top (rule 12) — the one
  deliberate difference in the pane, and it is a path upstream crashes on.
- **The scrollbar is the window's event proxy** (`Window.SetEventProxy(ScrollBar)`, `:1119`), not a
  press column, so the port binds `TopIndex` with `bindDictVariable` and hangs the redraw on
  `ControlAction.ValueChange` — the same idiom `LUSkillsSelection` uses for its authored scrollbar.

A missing window or `topics` table is reported by name and the half-built window is closed again
(rule 12); upstream would raise out of `LoadWindow`'s `None` at the first `GetControl`.

Pinned by `r1985-iwd2-help.test.js` (9): the modal open and the topic states, both `START_ROW` laws and
the clamp, the no-description-table report, the yellow/white recolour and the selection reset, the
visible slice with its `*` cells, and the description area. The r1980 window test now asserts the help
button reaches the real pane. Remaining GUIREC limbs: the level-up windows.

## 2026-12-07 — the level-up frame (r1986, GUIREC slice 8)

`CloseLUWindow` and `OpenLevelUpWindow` with `LUClassPress` (GUIREC.py:1166–1264) are window 54 of the
GUIREC pack: Next, the eleven class buttons with their current levels, the class help text and Cancel.
The kit step behind Next is still a named gap (r1987).

The one law worth spelling out is the **level difference** (`:1181–1190`):

```text
LevelDiff = GetNextLevelFromExp(xp, 5) - GetPlayerStat(pc, IE_CLASSLEVELSUM) - GetECL(pc)
```

The `5` is not the actor's class — it is the **fighter row** of `xplevel.2da`, and upstream says why
(`:1182–1186`): the original game ignored every other row, and `IE_CLASS` is not a bitfield (iwd2 never
updates it for multiclass actors), so the class id cannot drive the lookup. It reaches the table as
`CLASSID 5` → row name via `clastext`, which on IWD2 _is_ `classes.2da` (`CommonTables.py:50–51`), and
then `GetNextLevelFromExp` walks the row's thresholds. Reading the actor's own class here would give a
multiclass character a different diff than the game ever showed.

Two smaller ones:

- **The class titles are `LOWER` cell strrefs**, resolved through `GTV_REF` (`:1209–1211`) — the same
  cell the chargen class list uses, so the level-up frame and chargen cannot drift apart.
- **The order restrictions disable, they do not hide** (`:1216–1221`): `SPECF_MONKOFF` on button 7 and
  `SPECF_PALADINOFF` on button 8, the authored radio column staying in place. `LUClassPress` then
  writes only the chosen class's label (`oldLevel + LevelDiff`) and leaves the others at their current
  level, blanking the classes the actor has no levels in — `SetText(None)` clears upstream, so the port
  passes `null` through the same binding.

Pinned by `r1986-iwd2-levelup-frame.test.js` (9): the LevelDiff arithmetic (two xp positions), the class
buttons and their radio flag, both order lock-outs, the description proxy and Cancel, the missing
window/PC reports, `LUClassPress`'s label law, the double close, and the kit step's named gap. The r1980
window test now asserts no record limb claims to be unported.

## 2026-12-07 — the kit step (r1987, GUIREC slice 9)

`HandleSpecFlagExclusion`, `OpenLUKitWindow`, `LUKitPress` and the head of `LUNextPress`
(GUIREC.py:1266–1428) are window 6: the eleven class buttons' kit rows, the order-restriction law
behind them, and the hand-off into the ability/enemy chain.

Three readings that a straight transcription gets wrong:

- **`FindValue` answers `None`, not row 0** (`GUIScript.cpp:675–692`). The Python tests
  `if hasKits is None`, and the port's `findTableValue` answers `-1`, so the miss test is `hasKits < 0`.
  A truthiness test would be a real bug here: row 0 _is_ the first kit of the first class, so
  "no kits" and "kits start at the top of the table" must stay distinguishable.
- **`0x8000` in `orderFavs` is a kit id, never a class index.** The map is consulted twice —
  `orderFavs[k] == lucls` (a class id) and `orderFavs[k] == lukit` (a kit id) — so `0x8000` can only
  ever match the second. Reading it as "any class is fine" (the comment's spirit) is wrong: a paladin
  with the `0x8000` kit who picks a new class still gets `SPECF_PALADINOFF`, and only _picking_ kit
  `0x8000` returns early. Pinned both ways.
- **The "same class" probe indexes `Levels[lucls - 1]`** (`:1284`) — `lucls` is a class id and `Levels`
  is the class-level stat list, so the probe reads the stat of the class _before_ the one being
  levelled. It is upstream's own off-by-one, and it is what decides which of the two early exits
  applies; the port keeps it and says so.

Upstream `raise`s a `RuntimeError` on "picked a second kit of the same class" (`:1293–1294`). The port
logs the line first (rule 12) and then throws the same message, so the failure cannot be silent in a
harness that swallows exceptions.

`LUNextPress` does its own work — close the frame, publish `LevelDiff`, OR a just-picked kit into
`IE_KIT`, clear `LUKitJustSet`, re-run the order check, and compute `rankDiff = (levelSum+diff)//4 -
levelSum//4` — and then names the gap for the window it would open (`Abilities` or `Enemy`, both later
slices), so the chain never no-ops silently.

Pinned by `r1987-iwd2-kit.test.js` (11): the no-levels early exit, both spec flags, both same-class
early exits, the loud second-kit failure, the favourite-class paths (including the `0x8000` reading),
the no-kits short circuit, the kit window's own-rows-only law, the kit press storing the value twice,
and `LUNextPress`'s kit application with both rank-diff branches.

## 2026-12-07 — FinishLevelUp, and the end of GUIREC (r1988, slice 10)

`FinishLevelUp` (GUIREC.py:1430–1491) closes the level-up chain: saving throws, hit points, the racial
spell resistance, a new class's resistances, base attack and the class level, then the record repaint.
It is the function the ability/enemy windows call, so it is exported and pinned even though nothing in
the port calls it yet.

Three notes:

- **`SetupHP` expects the target level, not the difference.** `Levels[LUClass] += LevelDiff` happens
  _before_ the call (`:1446–1447`) and `LevelDiffs` carries the delta separately; passing the current
  level would give a character their hit points one level late.
- **The id/index conflation is deliberate.** `LUClass` is a classes.2da _row index_, `LUClassID` its
  `CLASSID` cell; upstream hands the **id** to `IDLUCommon.SetupSavingThrows`, which indexes
  `IDLUCommon.Levels` as `Class - 1`, and the **index** to `Levels[LUClass]` a few lines later. Both
  quirks are upstream's and both are kept, with the same one-line comment the Python carries.
- **The BAB write is a delta, not an assignment** (`:1470–1474`): the class's table names the row per
  level, and the actor keeps whatever bonus effects sit on top — `currentBAB + newBAB - oldBAB`.

Found here and fixed (FA-4): `IDLUCommon.AddResistances` added a 2DA cell read as _text_ to a stat
number, so every IWD2 class/race resistance was stored as `"05"` — and the racial save bonus in
`SetupSavingThrows` wrote the cell text straight into the save. Both now read the cell the way
`Table_GetValue` does without a type: as a number (`queryFieldSigned`, with a `Number(queryField)`
fallback for a stub without it).

Pinned by `r1988-iwd2-finish-levelup.test.js` (7): the racial resistance arithmetic, the BAB delta and
the class-level write, both clssrsmd branches, the flag reset plus the repaint report, the missing-PC and
missing-raceflag reports, and the missing-BAB-table report that leaves the class level alone. Record
`row` FA-4 in [found-issues.md](../found-issues.md).

## 2026-12-07 — the ability-point window (r1989, iwd2/Abilities.py)

`iwd2/Abilities.py` is one window with two modes, and the differences are all in the numbers around it:

- **Chargen (GUICG:4)** spends a pool of points (`DefaultCharGenPointsPool`, 16 in IWD2's ini) inside a
  range the tables narrow: `ABCLASRQ` per kit row, `ABRACERQ` per race (a min and a max column per
  score), then `ABRACEAD`'s per-race adjustment shifts _both_ ends (`:57–63`). A level-up (GUIREC:7)
  instead floors each score at the actor's **base** and caps it at 25 (`:32–35`).
- **`Add` is a module global that only the chargen path writes** (`:28–60`). The level-up path returns
  before touching it, so `RollPress`'s `10 + Add` is chargen-only arithmetic and the level-up branch
  overwrites `v` with the base score (`:83–85`). Treating `Add` as local to `CalcLimits` would leave the
  rolled scores at 10 for every chargen.
- **The score's bonus is `value // 2 - 5`**, printed `"%+d"` and coloured by `GetModColor` — red down,
  green up, white flat (`:66–72`, `:87`, `:92–94`). The colouring is not decoration: the same helper
  paints the bonus labels after every press.
- **`btn.Value` becomes a closure.** Upstream stores the ability index on the control and reads it back
  in the handler; the port wires `() => leftPress(svc, i)` per button and still sets `Control_SetValue`
  so a host that reads the value sees the same number.
- **The kit lookup needs an actor, the Python had a global id.** `GUICommon.GetKitRowName(Slot, True,
Kit)` is a port helper that takes the actor, so `Slot` is resolved through `svc.getPlayer` and a miss
  is logged (rule 12). (The same trap as FA-2, one layer down.)

`NextPress` writes all six scores onto the actor — including the ones the player never touched — and then
hands over to `iwd2/Enemy.py`, which is the chain's next slice; until it lands that step names the gap.

`LUNextPress` in GUIREC now opens this window when `rankDiff > 0`, so the level-up chain runs from the
record sheet through the kit step into the ability pane.

Pinned by `r1989-iwd2-abilities.test.js` (12): the colour law, the level-up window's furniture (no Back,
Done disabled, the description proxy, the modal shadow), the six rolled scores and their bonus colours,
`LeftPress`/`RightPress` with their caps, floors, sum-label colours and Done gating, the row help text and
its MINIMUM/MAXIMUM tokens, `NextPress` in both modes, `BackPress`, and the missing-window report.

## 2026-12-07 — the racial-enemy picker (r1990, iwd2/Enemy.py)

`iwd2/Enemy.py` is the last window of the IWD2 level-up chain before `Skills`, and it is shaped by two
preconditions that run _before_ anything is drawn:

- **The class must know the concept.** `CommonTables.ClassSkills.GetValue (ClassRow, "HATERACE")` names
  the 2DA the rows come from, and a `"*"` (fighters, wizards…) is a real skip, not an empty window: the
  window already loaded is closed and `NextPress (0)` continues the chain (`:74–79`). The second gate is
  IWD2-specific and numeric: a ranger gains a racial enemy at level 5 and every fifth level after, so a
  level-up computes `rankDiff = (rangerLevel + LevelDiff)//5 - rangerLevel//5` and skips when it is 0
  (`:70–72, :82–85`). Both skips pass `save = 0`, which is what keeps a skipped class from writing a
  stat — `NextPress`'s optional argument is the whole reason it has one.
- **`GenerateHateLists` reads nine slots but fills eight.** Slot 0 is `IE_HATEDRACE` raw; the loop is
  `range (1, len - 1)`, so slots 1..7 read `IE_HATEDRACE2 + i - 1` modulo 255 (the upper byte is junk)
  and slot 8 stays the initial 255 (`:125–133`). That asymmetry is load-bearing: `NextPress` writes to
  `RacialStats [RacialEnemies.index (0)]`, i.e. the _first empty_ slot, and because slot 8 is never
  read it can never be picked as the target — the ninth `IE_HATEDRACE*` stat is unreachable by design.
  The port keeps both facts and logs upstream's `ValueError` instead of throwing (rule 12).
- **Rows are three-way, not two-way.** A strref of 0 blanks and disables the row; a race id already in
  `RacialEnemies` shows its text but stays disabled (no duplicate picks); everything else enables,
  wires the press and binds `HatedRace` to the row's race id (`:33–46`). The "already picked" test is
  against the list, so it also locks the races the actor was born with.
- **`RacePress` needs a row index, and the port's table answers -1.** `FindValue` returns `None`
  upstream; a truthiness test on the port's `-1`/row-0 pair would be a bug (the FA family), so the miss
  is `row < 0` and logged, leaving Done shut (`:135–141`).
- **Chargen and level-up differ in furniture only**: GUICG:15 gets a Back button (`CharGen6`) and a
  focus, GUIREC:16 deletes control 10 and shows modally with the grey shadow (`:97–122`).

`Abilities.NextPress` now calls `Enemy.OpenEnemyWindow (0)` instead of naming the gap, so the chain runs
record sheet → kit → abilities → racial enemies. `NextPress`'s own tail (`Skills.OpenSkillsWindow (0)`)
is the remaining seam: `iwd2/Skills.py` is not ported, and the step logs that (rule 12) rather than
pretending the window opened.

Pinned by `r1990-iwd2-enemy.test.js` (15): the eleven-row paint in all three states, `RaceCount` and
its clamp, the radio-button flags, both windows' furniture (Back deleted / present, Done disabled, the
help text, the `TopIndex` scroll binding, the modal shadow versus the focus), both skip paths, the
missing-table report, `GenerateHateLists`' modulo and untouched ninth slot, `RacePress` with a hit and a
miss, `BackPress`, and `NextPress` in chargen, with a free slot, and with a full list.

**Gate fix.** `scripts/verify-status.mjs` rewrites `docs/engine/port-status.md` on every invocation, and
`npm run check` calls it (`--strict`), while `npm run port:report` ends with a prettier pass. The two
cannot both win: the report's committed form is the generator's compact one, so `prettier --check` failed
on it in every round after the check chain's own rewrite. The report is generated and never hand-edited
(rule 7), so it now sits in `.prettierignore` with the other generated trees — the gate stops formatting a
file whose shape belongs to its generator, and `npm run check` is green on a fresh `npm run port:report`.

## 2026-12-07 — the skill-point window (r1991, iwd2/Skills.py)

The last of the IWD2 level-up windows, and the one where the arithmetic _order_ is the whole law:

- **The pool is built in five steps and cannot be rearranged** (`:121–141`): `skillpts[0][ClassColumn]`,
  then `INT//2 - 5` per level, then the **floor of one point** (`:126–127`), then the chargen ×4
  (`:130`) and the per-level multiply (`:132`), then the race's `BONUS × LevelDiff` plus
  `LEVEL1_BONUS` when `Level < 2` (`:135–139`), and finally `IE_UNUSED_SKILLPTS` (`:141`). The floor
  sits **before** both multiplies, so a level-up with a negative INT bonus still hands out one point
  and chargen then makes it four. Hoisting the floor to the end, or merging the two multiplies, would
  change every IWD2 character's skills.
- **`ClassColumn` is 1-based in chargen and 0-based in a level-up** — `GetVar ("BaseClass") - 1` versus
  `GetVar ("LUClass") or 0` (`:113`, `:119`). The two variables come from different pages, so the
  asymmetry is not a typo to normalise.
- **`maxSkill = Level + 3` is compared against `ActPoint * Cost`** (`:37–38`, `:68`, `:249`). That
  product is how cross-class skills are capped without a second table: a cost-2 skill stops at half the
  rows a cost-1 one reaches. The same product gates the row's colour and the raise button.
- **The pair is raise-then-lower, and the ids are 14/15**: 14 runs `LeftPress` and is shut at the cap or
  with an empty pool (`:68`), 15 runs `RightPress` and is shut at the row's floor (`:70`). Reading them
  as "−/+" gets the gating backwards.
- **`StatLowerLimit` is a fixed sixteen-entry list** (`:23`) and the scrollbar's clamp is
  `newTopIndex + ButtonCount <= len(StatLowerLimit)` (`:90`) — the _array_, not the table, is the bound.
  A `skills` table longer than sixteen rows would index past it upstream; the port caps the loop, names
  the mismatch, and leaves the array at sixteen (rule 21).
- **The row index travels in the dictionary.** Every row button binds `Skill` to its index and the
  handler reads `GetVar ("Skill") + TopIndex`; the publish-on-press is `Button::DoToggle`
  (`Button.cpp:592–595`), which the port's `Button.onMouseUp` already calls, so the port keeps
  upstream's shape instead of threading the index through a closure (the Abilities window's choice, and
  here unnecessary). Pinned against a real `Button` and the GUI dictionary.
- **Chargen adds the race's bonus column**, one past `SKILL_COLUMN` because `skills.2da` has one fewer
  intro column than `feats.2da` (`:272–277`); a level-up adds nothing and stores the unspent pool in
  `IE_UNUSED_SKILLPTS` before opening the feats window (`:297–299`).

`Enemy.NextPress` now calls `OpenSkillsWindow (0)` and `boot.js` registers `Skills` in the IWD2 script
map, so the `SetNextScript ("Skills")` paths (Enemy's chargen skip and Feats' back button) resolve.
`Skills.NextPress`'s level-up tail (`Feats.OpenFeatsWindow`) is the remaining seam and logs that (rule 12).

Pinned by `r1991-iwd2-skills.test.js` (19): the press-to-dictionary law against a real button, both
windows' furniture, the two pools hand-computed (8 in a level-up, 22 in chargen) plus the floor-before-×4
case, the stat zeroing and floor read, the redraw's names/costs/values/colours and the raise/lower gating,
the `ActPoint × Cost` cap, the scrollbar clamp and its refusal, `RightPress`'s refund and floor,
`LeftPress`'s pool and cap, `JustPress`, `BackPress`, `NextPress` in both modes (including the racial
bonus column), the missing-table reports and the seventeen-row `skills` table bound.

## 2026-12-07 — the feat window and its callbacks (r1992, iwd2/Feats.py)

`iwd2/Feats.py` is the largest of the IWD2 level-up windows and the first user of
`GemRB.CheckFeatCondition`'s callback limb, so it settled two seams as well as the window:

- **A feat requirement is four stat pairs plus four operators, and `A_STAT` can be a callback name.**
  A negative `A_VALUE` turns `A_STAT` from a stat id into the name of one of the module's `Check_*`
  functions (`:37–43`). The engine then passes `pl` and `p[3..12]` (`GUIScript.cpp:10216–10224`), i.e.
  the three _B/C/D_ pairs — so `Check_AnyOfThree(pl, ass, a, bs, b, cs, c)` really receives B/C/D under
  names that say a/b/c. That is upstream's own naming, and `Check_MaximizedAttacks(pl, a, ass)` reads its
  two parameters in the opposite order from every other callback: the _value_ first, the _stat_ second.
  Both are kept; "fixing" either would silently change which feats an IWD2 character can take.
- **The level-up feigns the level it is granting.** When one of the four stats is the class-advancement
  stat (`IDLUCommon.Levels[ClassIndex]`), its required value drops by `LevelDiff` and is floored at zero
  (`:63–75`), which is how a feat that needs level 5 passes while the actor is still 4. The port writes
  the four values back into the scalars exactly as the Python does (the list aliasing upstream complains
  about at `:69` is not needed in JS either, but the shape is the same).
- **`GetBaseValue` grants what the class, race or kit already gives, and the bonuses do not stack** — the
  maximum wins (`:84–100`). `feats.2da` is transposed: its three intro columns put the class columns at
  `ClassIndex + 3` (base class) or `ClassColumn + 3` (kit), the race column is `racetext.SKILL_COLUMN`
  (skills.2da's is one _past_ it), and the kit column is looked up by the class/kit row name with
  `CLERIC_` shortened to `C_`. Upstream assigns that lookup to a **local** `KitColumn` (`:91`, no
  `global`), so the module global stays 0 and `OpenFeatsWindow`'s cleric-only column adjustment
  (`:260–265`) is dead code; the port keeps both halves and records it here rather than reviving it.
- **The five stars are drawn back-to-front.** The controls follow each other right-to-left while the
  `GUIPFC` frames fill left-to-right, so the loop counts `j` down from 4 and decides "this star exists"
  with `5 - j - 1 < MAX_LEVEL` (`:155–179`). A star for an existing level gets `LOCKED` and a `GUIPFC`
  frame (0 = taken, 1 = empty); a star past `MAX_LEVEL` is `DISABLED` and loses `PICTURE` while gaining
  `NO_IMAGE`. Note that nothing ever clears `NO_IMAGE` — the open blanks all five (`:305–307`) and the
  redraw only adds `PICTURE`, which is upstream's own sequence.
- **The pool is `featlvl["Level"]` + `featclas[Level - 1][ClassColumn]` per level, plus the race's
  `FEATBONUS` in chargen only** (`:272–275`). A pool of zero skips the window with `NextPress (0)` — no
  window, no save — before anything is built (`:277–280`).
- **Toughness is paid out before the spells window** (`:401–406`): `Feat 69` minus its base is the extra
  levels, three hit points each, written onto `IE_MAXHITPOINTS` and `IE_HITPOINTS` as base values. Feat
  69 is hardcoded upstream ("hp is tricky"), so it stays hardcoded here — this is game-script code, not
  shared engine code (rule 15).

**Seam fix (FA-8).** The first call to `CheckFeatCondition` with a callback name exposed that the
`feats` proxy resolved the module through the two-argument `resolveGUIScriptFunction`, which only reads
the flat (bg2) table. IWD2's `Feats` lives in its own directory, so every `Check_*` would have answered
"Callback failed" and silently disabled those feats. The lookup is now game-aware, and the resolved
function is called with the facade first, which is the shape every ported GUI-script module has.

`Skills.NextPress` now opens this window, and `boot.js` registers `Feats` in the IWD2 script map.
`Feats.NextPress`'s level-up tail (`Spells.SetupSpellsWindow`) is the remaining seam and logs that.

Pinned by `r1992-iwd2-feats.test.js` (30): `MAX_LEVEL`, the argument composition of `IsFeatUsable`
(including the callback limb and both feint cases), `GetBaseValue` in both modes and the kit column,
both windows' furniture, the two pools, the monk's evasion at the level-9 boundary, the zero-pool skip,
the three row states with their colours and buttons, the star frames and flags, the empty-pool sweep,
the scrollbar, the three presses, `BackPress`, `NextPress` in both modes (Toughness included), the four
missing-table reports, all seven callbacks, and the game-aware resolution that FA-8 was about.

## 2026-12-07 — the IWD2 spell step: one overloaded argument, three learn forms

`iwd2/Spells.py` (the level-up spell page) is a dispatcher, not a window: it wipes what chargen left
behind, hands the class its books through `IDLUCommon.LearnAnySpells`, and then either opens the picker
or moves on. Porting it (r1993) exposed three upstream shapes the port had not needed before.

- **`LearnPriestSpells`' third parameter is overloaded, and that is the law** (`Spellbook.py:749–768`).
  A classic game passes the cleric/druid **class flag** and the book is `IE_SPELL_TYPE_PRIEST`; IWD2
  passes the **book type** (`booktype = mask`) and zeroes the class mask, because IWD2's books are per
  book type. The port had treated it as a class flag on both games, which meant an IWD2 character's
  priest spells were looked up and learned into a book nothing reads (FA-9, `found-issues.md`). It is
  recorded rather than "cleaned up": collapsing the two meanings into a second parameter would have been
  a home-grown signature, and every future caller would have to remember the deviation.
- **`LearnPriestSpell` has three forms** (`:738–748`), not one: the classic plain `LearnSpell(pc, spell)`,
  IWD2 with the book type, and IWD2 domain spells with the book type _and_ the level (IWD2 cleric schools
  grant some spells at another level than `listspll` says). It is its own exported function now, so the
  forms are visible where they are chosen instead of hidden behind one call with a `-1`.
- **`listdomn` is indexed by the kit's absolute `classes.2da` row offset by the first cleric kit**
  (`GetLearnableDomainSpells`, `:562–588`). `GUICommonWindows.GetKitIndex` already answers the absolute
  row, so the offset is a subtraction, and a kit that cannot be resolved is upstream's "bailing out"
  print — logged here (rule 12) rather than reading column 0 and granting a stranger's domain.
- **`LearnAnySpells` sets the slots up for _both_ columns before the mage-skip** (`IDLUCommon.py:106–115`):
  `SetupSpellLevels` runs at `:112` and only then does `table == MageTable` continue. A class whose two
  columns name the same table therefore gets its slot table written twice and learns no priest spells —
  upstream's shape, kept, and pinned so a later "tidy-up" cannot quietly change the order.
- **The IWD2 picker stops at a logged gap.** `LUSpellSelection.OpenSpellsWindow` switches to a
  thirty-button `GUIREC:60` layout on IWD2 (`:77–80`), which is not ported yet. Rather than draw the
  classic `GUICG:7` window over an IWD2 spellbook — a wrong layout that would look like a bug in the
  game — the port logs the gap and returns. `GetMageSpells` says the same for its IWD2 hand-off. Both
  disappear when the layout lands.

Pinned by `r1993-iwd2-spells.test.js` (14): `UnsetupSpellLevels` (including the `MXSPLDRU` → `MXSPLPRS`
fallback), the domain walk's kit offset and its no-kit bail-out, `GetIWD2Spells` for a cleric and for a
wizard (excluded school, specialist school, usability), all three `LearnPriestSpell` forms, the IWD2
`LearnPriestSpells` branch (book type, already-known skip, level cap), `LearnAnySpells` (cleric book +
domain + the `sppr103` hack, the twin-column skip, the druid shapes plus `FEAT_EXTRA_SHAPESHIFTING`), and
`SetupSpellsWindow`'s three paths (chargen's domain wipe and `CharGen7`, the non-sorcerer `FinishLevelUp`,
the sorcerer picker). `boot.js` registers `iwd2/Spells`, and `Feats.NextPress` now opens it.

## 2026-12-07 — the arcane walk on IWD2 is the divine one, and a wrong window number

`Spellbook.GetMageSpells` (`:515–552`) has no IWD2 limb of its own: `:522–523` returns
`GetIWD2Spells(Kit, Usability, Level, baseClass)` outright, because IWD2 has no `spells.2da` list to walk.
The port had logged "the IWD2 spell picker is not ported yet; using the classic walk" and carried on with
`spells.2da` — a `WARNING` that named the gap but left the wrong data flowing. The hand-off is now real, and
it normalizes `GetIWD2Spells`' `[resref, type]` pairs into the same `{ref, spell, type}` records the classic
limb returns, so the picker reads one shape whichever game it runs on. `baseClass` is the fourth argument
upstream already had; the picker passes the class row (`IE_CLASS` in chargen, `LUClassID` on a level-up,
`:158–165`).

Also corrected: the deferral note in `OpenSpellsWindow` called the IWD2 level-up window `GUIREC:60`. It is
**`GUIREC:8`** (`:130`) with `ButtonCount` raised to 30 (`:77–80`) and its own control ids (`:131–134`). The
earlier number came from a misread of the button count as a window id; the note is fixed, and the committed
decision entry above keeps the old text rather than being rewritten (this log is append-only).

Pinned by `gui-spellbook.test.js` (a wizard and a cleric walk through `getMageSpells` on IWD2, and the
returned record still carries the whole spell).

## 2026-12-07 — the IWD2 picker is the same function with different numbers

`LUSpellSelection.py` never had a second picker: `OpenSpellsWindow` branches per game family, and r1995
removed the port's logged gap so it does the same. The IWD2 limb is four differences, and each one is
upstream's own line:

- **`ButtonCount = 30`** on a level-up (`:77–80`), a six-wide grid, and `RowIndex` steps six per page
  (`:665–681`). `EnhanceGUI` stays 0 on IWD2 (`:63–65`), so no scrollbar is created and no 25th button is
  added — the port's classic limb did both unconditionally until now.
- **The record sheet's ids**: done 33, description 30, points-left `0x10000022` (`:131–134`), against the
  classic 28/26/`0x10000018` and BG2:EE's 42/41.
- **`Class` is the level-up's own row** (`:158–165`): `LUClass` indexes `classes.2da` and its `CLASSID` is
  what `GetIWD2Spells` turns into a `listspll` column. The learn walk and the memorisation walk must use
  the same value — the second one did not (FA-11).
- **The book type is named on the learn call** (`:264`): `GemRB.LearnSpell` takes a _type_ and the binding
  shifts it into the actor's _mask_, so the port has to shift too (FA-10). It previously passed the type
  straight through, landing every IWD2 pick in book 0.

`CloseAndContinue` (`:307–325`) also differs: BG1 closes the picker and calls its own
`CharGenCommon.next()`, which the port has not ported, so that limb now logs the gap instead of pretending
`GUICG6` is the next page (the old stand-in was pinned by r1670 and its assertion was corrected). The
`UpdateScrollBar` arithmetic (`:225–244`) was re-derived from upstream's `ButtonCount`, not from the drawn
buttons: the EE/GUI 25th slot is not part of the count, which is why the level-up limb divides
`extra - 1` by five.

Pinned by `r1995-iwd2-picker.test.js` (6): the window and its ids, thirty buttons with no added furniture,
the class row indexing the walk, the shifted learn mask plus `FinishLevelUp`, IWD2's `CharGen7` on the
empty path, and a wizard chargen that learns, memorises and continues.

## 2026-12-07 — the party formation screen, and two port helpers it needed

`iwd2/SPPartyFormation.py` (r1996) is where IWD2's chargen ends: `CharGen9` hands over to it, and it is
the only place the six slots of a new party exist before `EnterGame`. Its laws are all UI wiring, plus two
details the port had never needed:

- **`SetFlags(IE_GUI_BUTTON_NORMAL, OP_SET)` is `setFlags(0, BitOp.SET)`.** `ButtonFlags` has no `NORMAL`
  member because NORMAL is the empty flag set, and `OP_SET` is `BitOp.SET` (0) — not `BitOp.OR` (2). The
  first draft of the port used `OR` and would have set "no flags" by OR-ing zeros, which happens to work
  for this one call and silently breaks the moment the mask is non-zero, so the constant is spelled out.
  Nothing else in the tree uses `NORMAL`, so nothing else had to change.
- **`GView.SetSize` landed as a helper** (`GUIClasses.py:112–116` → `GUIClasses.setSize`). The formation
  screen collapses its six authored labels with `Label.SetSize(0, 0)`, which is the `GetFrame`/`SetFrame`
  pair upstream exposes to Python, not a control method the port had. It sits next to `setPos` — the same
  helper, with the same shape.
- **`Done` is gated on portraits, not on characters** (`:62–67`, portrait read `:39`): a slot counts only when
  `GetPlayerPortrait` answers one, and `PartyIdx` 0 in `EnterGamePress` means "made here", so the equipping
  waits one tick (`SetTimedEvent(EquipBestWeapon, 1)`) for the characters to exist. `EquipWeapon()` goes
  through `ExecuteString` per member, which is upstream's script call, not a host convenience.
- **The review sheet is the record sheet**, not a copy: `ReviewPress` opens GUISP:8 and calls
  `GUIREC.DisplayGeneral` and `DisplaySkills` into its two panes. Reviewing and the record page therefore
  cannot drift apart.

Pinned by `r1996-iwd2-party-formation.test.js` (8): the empty and filled slot shapes with their `Slot`
bindings, the Done gate, the exit confirmation's three buttons, both exit tails, `CharGen`, the timed
equip plus the `PartyIdx` 1 contrast, and the review panes.

## 2026-12-07 — the first three chargen pages, and the two table laws they pin

`iwd2/Gender.py`, `iwd2/Race.py` and `iwd2/Alignment.py` (r1997) are the first three steps of IWD2's
`CharOverview` chain — GUICG 1/2/3, each a page of radio buttons that writes one stat. They are small,
but between them they carry the two table laws the rest of the chain will lean on:

- **`RACETEXT.ID` is the value, not the row.** `Race.SetVarAssoc("BaseRace", Races.GetValue(RaceName,
"ID", GTV_INT))` (`:36`) binds the button to the _game's_ race id, so the same press both writes the
  dictionary and (through `GetRaceRowName`) resolves back to the row; binding the loop index instead
  would look right on a table whose ids happen to start at 0 and break on every other one. The page also
  reads `DESCSTR` off the resolved row (`:63`) — one lookup, two uses.
- **`ALIGNMNT` is a class × alignment matrix.** `Alignment.OnLoad` disables all nine buttons and then
  re-enables exactly those whose column (named by `ALIGNS` column 4) is non-zero for the row named by
  `Classes.GetRowName(GetVar("Class") - 1)` (`:26–35`). Two things here are easy to get wrong: `Class`
  is a **row index** at that point in the chain (hence the `- 1`), and the dictionary value is **1-based**
  (`i + 1`), so `NextPress` subtracts one again before reading `ALIGNS` column 3 for the `IE_ALIGNMENT`
  value (`:76–77`). The page therefore has an off-by-one on both sides, by design.
- **Gender's two radio pairs share one variable.** GUICG:7/8 are the icon buttons and GUICG:2/3 the
  labelled ones; upstream binds all four to `Gender` 1/2 and gives both pairs the _same_ two press
  handlers (`:32–53`), so clicking either half moves the other. Reproducing only one pair would still
  look right in a screenshot — the law is the shared binding, and that is what the test asserts.

One port-side convention worth naming: the pages draw already-resolved text, so `Race`'s `SetText` of a
`NAME` cell becomes "resolve it if it is a number (a strref), otherwise use it as the label"
(`Race.setCellText`). Upstream hands the cell to `SetText`, which takes a strref integer, and the engine
resolves at draw time; the two agree on what is painted, which is the contract that matters.

Pinned by `r1997-iwd2-chargen-pages.test.js` (11): both radio pairs and the shared `Gender` binding, the
enable/Done gate, `IE_SEX`, both `Race` branches with `BaseRace`/`Race` and the `DESCSTR` lookup, the
`ALIGNMNT` matrix read for a paladin against a fighter, the 1-based `Alignment` binding and its
`IE_ALIGNMENT` round trip, and every back/next hand-off.

## 2026-12-07 — the subrace page, where `PURE_RACE` turned out to be a row name

`iwd2/SubRaces.py` (GUICG54, r1998) is the page `Race.py:68` hands over to, and reading it changed what
the previous round's race page is doing: in `SUBRACES.2DA`, `PURE_RACE` is **0 on a race without
subraces and the pure row's own name on one with them** — not a boolean, and not (as I had assumed while
porting `Race.py`) "the base race id". The page then builds each subrace's racetext row by string
concatenation, `{PURE}_{SUBRACE<n>}` (`:51`), so the elf's wild-elf button reads `RACETEXT.ELF_WILD`
for its `UPPERCASE` label, its `ID` (the value bound to `Race`) and its `DESCSTR`. `Race.py`'s
`!= 0` test works on both shapes, so nothing in `Race.js` had to change — but the r1997 test fixture did:
it had `ELF 1`, which no real table contains. It now carries the honest shape, and the branch is pinned
against a name rather than a flag.

Three details of the page are worth keeping:

- **An absent subrace keeps its button.** `SUBRACE<n>` == 0 disables the button, ORs in `NO_IMAGE` and
  clears its text (`:46–49`) instead of leaving the control out, so the page's layout is identical for a
  human and an elf. A port that skipped the missing buttons would look right only for the races whose
  subraces happen to fill slots 2–4.
- **`GetValue` on a cell the table does not have is 0.** The C++ returns an int, and the 2DA default
  marker `*` is that same "no value" case; the port's `tableGetValue` returns the marker string, so
  `SubRaces.cellInt` maps `*`/absent to 0 and leaves any real name (`WILD`) non-zero. Without it the
  empty case would take the subrace branch and build a racetext row named `ELF_*`.
- **The value bound to `Race` here is the row's `ID`**, not the row index — the same law as `Race.py`'s
  `BaseRace`, and the one `CharGen3` then splits into `IE_RACE` (`BaseRace`) and `IE_SUBRACE`
  (`Race`, low byte, or 0 when it equals the base). Back scraps both.

Pinned by `r1998-iwd2-subraces.test.js` (5): the pure plus named-subrace fill with its `{PURE}_{SUBRACE}`
rows and `Race` ids, the emptied-but-present absent subraces, the per-pick description, both back/next
tails, and the two refusals (missing `subraces.2da`, unknown base race) as named log lines.

## 2026-12-07 — the class page's two passes, and one helper for table cells

`iwd2/Class.py` (GUICG2, r1999) is the page behind the "Class" step, and it is the first chargen page
that is not a flat list: it makes **two passes over the same twelve buttons**. `SetupClassList`
(`:60–111`) fills them with the base classes (`classes.2da` `CLASS` column 0) that `clsrcreq` allows for
the race the player already picked, labels each from `ClassText.LOWER` and binds it to its **1-based row
index** in `Class`. Picking a class that has kits rewrites those buttons with that class's kit rows
(`CLASS` == the class's `CLASSID`, `:133–146`), which bind the same variable the same way — so `Class` is
a row index in both passes and only `NextPress` (`:172–181`) decides what it meant: a kit's `CLASS` is
already its base class' index, a base class pick is its own, and that value becomes `BaseClass` for
`iwd2/CharGen4.py` to split into `IE_CLASS` + `IE_KIT`.

Two laws of the page are easy to lose in a port that only looks right:

- **Done means "no kit is owed" only in the first pass.** A class whose `CLASSID` some row names as its
  `CLASS` has subclasses (`:28–36`), and Done stays disabled until a kit is picked (`:38–41`, `:120`);
  a class without subclasses unlocks Done on the press (`:39`). The second pass' back button
  (`BackPress2`) therefore has to rebuild the whole list, and it lands back in `AdjustTextArea` with the
  kit still chosen — a kit's `CLASSID` names nothing, so Done comes back **enabled**. That looks like a
  bug and is not: it is the same two lines running on a different value.
- **`CLSREQ` is keyed by row names on both axes.** `clsrcreq` is indexed `[class name][race name]`, not
  by ids, and it is read with `GTV_INT` (`:83`) because the cell is compared (`Allowed == 0`), never
  displayed. The same is true of the `CLASS`/`CLASSID` pair: an int read, so the port asks for one
  explicitly instead of letting a textual cell through as `"*"`.

The duplication that three pages had grown (Race, SubRaces and now Class each resolved a 2DA cell into a
control label) collapsed into one port-addition helper, `GUIClasses.setCellText` — a numeric cell is a
strref and is looked up, a textual one (a `NAME`/`LOWER` label, or 2DA's `*`) is used as it is. Upstream
hands the cell to `SetText` and resolves at draw time; the port draws resolved text, and this is the one
place that decides which is which.

Pinned by `r1999-iwd2-class.test.js` (8): the base-class pass with its `clsrcreq` gate (a paladin keeps
its label and stays shut for an elf), the kit rewrite with its row-index bindings, the kit-less class
unlocking Done, `ClassPress2`/`BackPress2`, `BaseClass` for a kit against a base class, the Back tail
that zeroes `IE_CLASS`/`IE_KIT`, and the two refusals as named log lines.

## 2026-12-07 — the colour page, and three functions that were living in the wrong file

`iwd2/Appearance.py` (GUICG13, r2000) is 46 lines and almost all hand-off, but porting it turned up
three placement problems that would have turned into divergent copies:

- **`ColorStatsFromPortrait` / `ColorStatsFromEETables` were in `GUICG13.js`.** They are `PaperDoll.py`
  functions (`:19–63`) and the IWD2 colour page needs the first one, so `GUICG13.js` was on its way to
  becoming the home of a shared colour law. Both moved to `PaperDoll.js`, `GUICG13.js` now imports
  `colorStatsFromPortrait`, and its tests stayed green (they never named the function directly — which is
  exactly why the wrong home survived this long).
- **`FindPortraitTableRowName` was not ported at all** (`GUIPortraitCommon.py:155–160`). The page needs
  the row _name_, not the index `FindPortraitRow` answers, plus the gender fallback: if the row the
  portrait file lands on is the wrong gender, the first row of the wanted one is used. It now sits next
  to `FindPortraitRow` in `GUIPortraitCommon.js`, and a test pins the fallback (a male portrait name with
  a female character reads the female row's colours).
- **`PaperDoll.StanceAnim = "G11"` is an import-time assignment upstream** (`Appearance.py:16`) because
  GemRB loads a GUI script when it runs it. The port imports every GUI module once at boot, so the same
  line at module scope would change the paperdoll of _every_ game — BG2's included. It is therefore set
  at `OnLoad` (the moment this page appears) with the reason in the file header and in the test
  (`getStanceAnim()` is `"G11"` after the page loads). This is a load-order deviation forced by the
  port's eager imports, not a change of behaviour.

Two smaller findings worth recording: `colorStatsFromPortrait` spreads its fixed colours over **all four
bytes** (`0x17` → `0x17171717`), which is easy to get wrong in an expectation and was — the first draft
of the test asserted `0x171717`; and only Done writes the colours (`NextPress` → `SaveStats`), so Back
must leave the actor untouched, which the test asserts by checking nothing was written at all.

Pinned by `r2000-iwd2-appearance.test.js` (5): the portrait row's colour set (including the three fixed
bands), the gender fallback, Done writing all seven stats and advancing to `CSound`, Back leaving them
alone and returning to `CharGen7`, and the missing `pictures.2da` refusal as a named log line.

## 2026-12-07 — the import page: a page that makes a character instead of editing one

`iwd2/ImportFile.py` (GUICG20, r2001) is the only chargen page that does not edit a character — it
**creates** one. `CharOverview`'s Import button records `NextScript` in a token and switches to this
page (`CharOverview.py:292–295`), which keeps the overview frame open behind it with three of its
buttons disabled (`ImportFile.py:44–47`); picking an entry from the `CHR_EXPORTS` list calls
`CreatePlayer(name, slot | 0x8000, 1)`. The high bit is GemRB's "this is a PC being created" flag
(`GUIScript.cpp:5305–5345`, ported as `createPlayer` in r1590), and it is what makes the created
creature land in the chargen slot rather than beside it. Only after that call do the portraits exist,
so `SelectFile` copies them into `CHARNAME`/`SmallPortrait`/`LargePortrait` and only then unlocks Done.

Three things the port keeps rather than tidies:

- **Done and Cancel are both two-window closes.** `DonePress` closes the page and the frame and sets
  `ImportedChar` (`:66`) before handing to `CharGen7`; `CancelPress` closes the same two and returns to
  `GetToken("NextScript")` (`:75`). Closing only one of the two leaves the overview frame up with its
  buttons disabled — a dead end — so the test asserts both counters.
- **Upstream's own comment says the hand-off is fuzzy** (`:60–65`): the character is a complete object
  while chargen has no object of its own. The port keeps the behaviour and the note, and does not invent
  a stat-merge that upstream explicitly declined to write.
- **The list is `CHR_EXPORTS`, wired through `ControlAction.Select`.** `TextArea::Action::Select` is
  `ACTION_CUSTOM(0)` (`TextArea.h:220`), which is why `OnSelect` maps to the same numeric key as
  `CustomAction` — the port spells the constant `ControlAction.Select` so the page reads like upstream.

Pinned by `r2001-iwd2-import-file.test.js` (5): the two windows with the frame's three buttons dark and
Done shut, the selection's `0x8000` call with its three tokens and the portrait, Done's flag plus
`CharGen7`, Cancel's return through the token, and the two refusals (missing frame, missing list) as
named log lines.

## 2026-12-07 — the voice-set page: two sources of order, and selecting is playing

`iwd2/CSound.py` (GUICG19, r2002) is the only chargen page whose content is not a table: the list is the
`CHR_SOUNDS` resource directory (`:41`), and the page never reads a table for it. What the table
supplies is something else entirely — `CHARSND.2DA`'s **row order** is the order the previews speak
(`:24–25`), so `VerbalConstants` is the row _names_ in table order and `SoundIndex` walks them. Two
sources of order for one list is exactly the kind of thing a port can flatten without noticing: the list
order only decides what the player sees, the table order decides what is heard.

Three more laws the round pinned:

- **Selecting is playing.** `SelectSound` is `PlayPress` (`:70–72`), so a list click writes the voice set
  with `SetPlayerSound(Slot, choice)` and speaks the next constant immediately. There is no separate
  confirm step, and no separate "current selection" to keep.
- **The default entry is gendered**: `Sound` = 0 for a female character and 21 for anyone else
  (`:42–45`), set _before_ `SetVarAssoc("Sound", 0)` binds the list — so the dictionary value and the
  list's own association disagree on purpose for a male character, and the press handlers read the list.
- **The cursor wraps at the table's size** (`:87–92`). That wrap is also the page's only loop bound: the
  index is never more than the row count, which is what rule 21 asks for instead of an arbitrary cap.

Roadmap note: `Autodetect` is the last non-overlay script and it is **not** a page — it is
`AutodetectCommon.CheckFiles` over `os.listdir` of the game path plus `GemRB.AddGameTypeHint`, and the
port has neither the directory-listing seam on the facade nor the hint global. That deserves its own
round with the filesystem seam rather than a page-shaped shortcut.

Pinned by `r2002-iwd2-csound.test.js` (6): the table-ordered constants with the female and male defaults,
Play's `SetPlayerSound` plus the advancing constant, selecting doing the same, the wrapping cursor, both
back/next tails, and the two refusals as named log lines.

## 2026-12-07 — the load window: the row index lives in the button, and the list is `mpsave`

`iwd2/GUILOAD.py` (GUILOAD 0/1, r2003) is the first page ported here that reaches into the save system
rather than a 2DA, and its shape is decided by two upstream choices:

- **The row index travels in the button.** Each of the five rows gets `SetValue(i)` on its Load and its
  Delete button (`:36`, `:42`) and the handler reads `btn.Value` (`:112`, `:145`) instead of closing over
  the loop variable. That is also why the delete confirmation copies the _sender's_ value onto its own
  Delete button (`:174`): the confirmation knows nothing but the offset, and it must survive the page
  being redrawn underneath it. The port keeps the argument-passing shape (`loadGamePress(svc, btn)`),
  which is what `Control::PerformAction` gives every handler anyway (`h(this)`,
  `core/GUI/Control.js:320`).
- **The save directory is fixed before anything is read.** `SetToken("SaveDir", "mpsave")` (`:23`) runs
  before `GetSaveGames()`, and IWD2 has no campaign chooser to change it — so the same `mpsave` the
  party-formation page enters the game with is the one the load window lists.

The redraw (`:68–107`) is one loop over five rows and a nested one over `min(6, MAX_PARTY_SIZE)`
portraits; everything it paints comes off `SaveGame`'s own accessors (`core/SaveGame.js:49–95`:
`getSaveID`, `getName`, `getDate`, `getGameDate`, `getPortrait`, `getPreview`), so the page has no save
knowledge of its own. Two refusals were added on the port side and logged (rule 12) where upstream would
have thrown an `IndexError` past the end of the list: a Load or Delete whose row no longer exists.

Quick load lives in the same file and has the quirk worth naming: the quick save is `GetSaveID() == 1`,
**except in the expansions, where it is simply the second entry** (`:127`) — so the walk breaks on the
first match of either rule rather than sorting.

One vestigial upstream global, `TextAreaControl` (`:16`), is never assigned in this file; the port
omits it rather than carrying dead state.

Pinned by `r2003-iwd2-guiload.test.js` (7): the five rows with their values and locked previews, the
redraw's filled and empty rows, Load's `TopIndex + value`, the delete flow through the confirmation with
its stepped top index, the confirmation's own wiring and modal shadow, quick load's three cases, and the
two out-of-range refusals as named log lines.

## 2026-12-07 — `GameType=auto` runs the real autodetect, and the mount root gets its own listing

Until now `detectGameType` (`core/Resources/game-sources.js`) guessed: `engine.lua` next to the data
meant EE, everything else meant classic BG2. GemRB has a mechanism for exactly this moment, when the
game type is not configured yet and no game data has been imported: `GUIScript::Autodetect`
(`GUIScript.cpp:13256–13283`) walks every directory under `GUIScriptsPath/GUIScripts`, executes each
one's `Autodetect.py` (`:13260–13268`), and then reads the weighted hint the modules left behind
(`:13271–13279`). It is a _file-probing_ mechanism, not a data one — which is why it can run before
`GameData` exists. **r2004 ports it**: `GUIScripts/AutodetectCommon.js` (the dictionary and
`CheckFiles`, `AutodetectCommon.py:9–34`), `GUIScripts/Autodetect.js` (BG2's five files → hint 90, plus
the two demo TTFs that set `BG2Demo`, `bg2/Autodetect.py:9–29`), `GUIScripts/iwd2/Autodetect.js` (IWD2's
eight files → hint 100, `iwd2/Autodetect.py:9–24`), and `autodetectGameType` in the GUIScript plugin
(the walk, `:13256–13283`), with `AddGameTypeHint`/`getGameTypeHint` as the hint itself
(`:12654–12655`, `:12679–12681`).

Four decisions inside that, three of them the port's own:

- **The mount root needs a listing the port did not have.** `AutodetectCommon.py:12–19` is
  `os.listdir(GamePath)` plus, if a `DATA` entry is present, `os.listdir(GamePath/data)` — the whole
  point being that these are _loose files that no importer has opened yet_. The VFS's
  `DirectoryIterator` (`VFS.cpp:655–774`) cannot do it for the usual GamePath, which is the mount root:
  `DirExists("")` answers false before the host is ever asked (`VFS.cpp:196–197` keeps that), so the
  iterator is empty and every probe would fail at boot. Rather than weaken `DirExists` (which many
  callers rely on) the port adds one seam, `listDirectory(path)` in `core/System/VFS.js`: the host's
  `listSync` names, `[]` and a WARNING when there is no host filesystem or the listing throws, which
  is `os.listdir`'s shape minus the exception. `DirectoryIterator` still governs every path that has a
  name; nothing else routes through the seam.
- **The dictionary is built by an explicit call, not at import.** Upstream reads
  `GetSystemVariable(SV_GAMEPATH)` and fills `fdict` when the module is first imported, and the module
  is imported once. The port imports every GUI module once at boot with no game path in hand, so
  `loadFileDict(gamePath)` takes it and the detector calls it; `resetAutodetectCommon()` exists for
  test isolation only. Same contents (`START.CHU` and `KITLIST.2DA` are one set, the `data` directory
  itself never an entry), same answers.
- **The walk is a registry, not a directory scan.** Upstream lists `GUIScripts/*/` on disk and executes
  what it finds. The port has no script files to list — it has modules — so `boot.js` holds
  `AUTODETECT_MODULES = { bg2, iwd2 }` and the runner walks that. This is safe _because of_
  `AddGameTypeHint`'s rule (`:12679–12681`): only a strictly heavier weight replaces the hint, so the
  result is the maximum over the modules that ran and cannot depend on their order. The honest gap is
  the modules that do not exist yet: `bg1`, `iwd`, `how`, `pst` and `demo` have no ported
  `Autodetect`, so their data would find no hint here — they are Phase 9 games (BG1 pack) and PST
  (Phase 8), and each gets its registry entry with its module.
- **`auto` with no hint falls back instead of failing.** Upstream's `Autodetect` returns false and
  `GameType` stays unset, after which the first `GUIScripts/<game>/…` lookup fails and the boot with it
  (`:13279` logs "Failed to detect game type."). The port logs the same ERROR, names the deviation, and
  then still answers with the old `engine.lua` heuristic so a boot can proceed — a deliberate host-side
  kindness, recorded here because it is a deviation from a mechanism, not a convenience in one. When
  every targeted game has its module the fallback becomes unreachable and gets deleted.

The demo flag follows the same shape: `GemRB.BG2Demo` (`bg2/Autodetect.py:20–29`) is `isBg2Demo()` here,
and `boot.js` asks it instead of probing `benevent.ttf` inline for the chargen path — one mechanism, one
place. Pinned by `r2004-gametype-autodetect.test.js` (7): the dictionary over a real tree (root, the
`data` descent, upper-casing, `data` itself excluded), `CheckFiles`' listing-then-`HasResource` order
with `Silent=True`, BG2's five files and the demo pair, IWD2's eight and `SUBRACES.2DA`, the
heaviest-hint-wins and tie-keeps-first rule, the runner's two announcements and its failure line, and
`detectGameType`'s three cases (explicit type untouched, hint wins, no-hint fallback named).

## 2026-12-07 — IWD2 keeps its own world overlay, and its plot death is a strref away

Upstream ships `GUIScripts/GUIWORLD.py` for BG2/PST and a _separate_ `GUIScripts/iwd2/GUIWORLD.py`;
they share function names and little else. **r2005 ports IWD2's copy** as
`GUIScripts/iwd2/GUIWORLD.js` and registers it under `GAME_SCRIPT_MODULES.iwd2.GUIWORLD`, so every
`RunFunction("GUIWORLD", …)` the core makes (`Interface.cpp:1934–1954`, `DialogHandler.cpp:167`,
`Game.cpp:1660`, `Actor.cpp:5746–5749`, `FXOpcodes.cpp:1507–1509, 4346–4349`) resolves to the IWD2
body when the mount is IWD2 — the same `sys.path`-order trick the port already uses for `QuitGame`,
`Game`, `Start` and the rest.

The differences are all structural, which is why a branch in the shared file would have been wrong
(rule 15):

- **The pack places the continue button.** IWD2 calls `LoadWindow(9, pack, WINDOW_BOTTOM|WINDOW_HCENTER)`
  (`iwd2/GUIWORLD.py:23`) and does nothing else; the shared file loads it unpositioned and then moves it
  under `MSGWIN` (`GUIWORLD.py:32–42`). The port passes the position flags through and never touches the
  frame.
- **`DialogStarted` sizes the pane, it does not close the top window.** IWD2 omits the shared
  `CloseTopWindow()` and instead calls `MessageWindow.UpdateControlStatus()` after setting `GS_DIALOG`
  (`iwd2/GUIWORLD.py:28–39`), which is what grows the message pane to `LARGEDIALOG`. Because the port's
  `MessageWindow.updateControlStatus` is the bound pane handler, the effect is observable: the same
  facade that leaves `controlStatus` at `GS_DIALOG` under the shared module reaches
  `GS.LARGEDIALOG | GS.DIALOG` under IWD2's — that pair is the pin.
- **No demo, no tooltip suppression, no focus hand-off.** The two openers use strrefs 9371/9372
  unconditionally (the shared file swaps in 67/66 for the GemRB demo and sets
  `IE_GUI_BUTTON_NO_TOOLTIP`), and `NextDialogState` does not push focus to `MSGWIN`. Ported as
  written, with the demo case pinned as a contrast against the shared module.
- **Two death entries, one window.** IWD2 has `DeathWindow` (reason 16498) _and_ `DeathWindowPlot`
  (reason 32848, a plot-critical creature died). Both change the music instead of playing the death
  movie, hide the GUI, store the reason in `QuitGame1`, and schedule `DeathWindowEnd` ten ticks out;
  `DeathWindowEnd` reads the variable back (`:103`) instead of hardcoding 16498 as the shared file does.
  This matters beyond IWD2: `Actor.cpp:5746–5749` and the two wipe checks in FXOpcodes call
  `DeathWindowPlot` **on every game**, so on BG2 it is a no-op — upstream `RunFunction(..., false)` is
  silent about it (`GUIScript.cpp:13424–13430` only logs when `report_error`), and the port's existing
  named-miss log for a missing GUI function is the rule-12 addition there, not a new behaviour.
- **`DeathWindowEnd` loads window 17 with no position flags** (`:100`), where the shared file passes
  `WINDOW_BOTTOM|WINDOW_HCENTER` (`GUIWORLD.py:119–122`) — IWD2's CHU carries its own geometry.

Three functions are the shared ones verbatim (`CloseContinueWindow`, `QuitPress`, `LoadPress`, whose
upstream copies differ only in whitespace) and are imported rather than duplicated — including the
port's `returnToStart`/`openLoadWindow` host seams, which keep working the same on both games. The one
place the port adds a refusal is `DialogEnded`: IWD2 indexes `ContinueWindow` without checking, so a
close without an open button would raise `AttributeError` after the action-bar refresh; the port names
it and keeps the refresh (rule 12).

Pinned by `r2005-iwd2-guiworld.test.js` (9): the resolver picking IWD2's module for `iwd2` and the
shared one for `bg2`/`how`, the position flags and the untouched frame against the shared move, the
`GS_DIALOG` pane sizing with the shared module as the contrast, no top-window close, the two strrefs
against the shared demo pair, `DialogChoose` from `DialogOption` with the window left open, both death
entries' `QuitGame1` values, the modal death window with its Load/Quit pair and the three shared
functions, and `DialogEnded`'s named refusal.

## 2026-12-07 — IWD2's journal is the chapter diary, and its day is spelled differently

bg2's journal (`GUIScripts/bg2/GUIJRNL.py`, 279 lines) has four section radios, a date/name sort
toggle and a user-note editor with a delete confirmation. **IWD2's has none of that** — 102 lines that
paint one chapter at a time — and where the two files do the same thing they disagree on a token name.
**r2006 ports IWD2's copy** as `GUIScripts/iwd2/GUIJRNL.js` under `GAME_SCRIPT_MODULES.iwd2.GUIJRNL`,
so the journal the player opens in an IWD2 game is IWD2's script, not bg2's.

What the port had to keep straight:

- **`GAMEDAY`, not `GAMEDAYS`.** Both files stamp the date from `YEARS` (`STARTTIME // 4500`,
  `STARTYEAR`) and publish `HOUR`, `YEAR` and the `DAYANDMONTH` variable identically, but IWD2 writes
  the day count into `GAMEDAY` (`iwd2/GUIJRNL.py:70`) while bg2 writes `GAMEDAYS`
  (`GUIJRNL.py:112` — the shared port's `getGameTime` says so in a comment). The 15980 format string is
  a game-data string, so the token name is the whole contract; a cross-wired name prints an empty date
  with no error anywhere. The pin asserts `GAMEDAY` is written and `GAMEDAYS` is not.
- **The title is composed, not a strref.** `Window.GetControl(5).SetText("[color=FFFF00]" +
GetString(16202+Chapter) + "[/color]")` (`:52`) — bg2's uses `SetText(15873)` and lets the chapter
  number come from the `CurrentChapter` token inside that string. Both are ported as written; neither
  is generalised into the other.
- **One repaint per entry.** `Text.SetText(JournalText)` sits _inside_ the accumulate loop (`:76`), so
  a five-entry chapter repaints five times with a growing string. It is redundant work, and it is what
  upstream does; the port keeps the call where upstream indents it and the pin counts the repaints
  (two entries → two `setText` calls, the first carrying only the first entry).
- **No alias, no state that the file does not have.** The module global is `JournalWindow` (kept, for
  the two arrows), and there is no `AddAlias("WIN_JRNL")`, because nothing in IWD2's file reads the
  journal by name — only bg2's `ToggleOrderWindow` does. `Chapter` is clamped by
  `GetGameVar("chapter")` on the way forward (`:94–95`) and by zero on the way back (`:84–85`); the
  commented-out `GetJournalSize(Chapter+1)` test above the forward check is dead upstream and stays dead.
- **The top-window pair is the shared one.** `ToggleJournalWindow` / `OpenJournalWindow` are
  `CreateTopWinLoader(2, "GUIJRNL", ToggleWindow|OpenWindowOnce, InitJournalWindow, None, True)`
  (`:78–79`) — identical arguments to bg2's, with IWD2's initer. The port wires it through the same
  `createTopWinLoader` helper, so the pause bookkeeping and the `WIN_TOP` focus gate are shared code
  (already pinned by `r1879-topwindow-lifecycle.test.js`), not a second implementation.

Two refusals were added where upstream would raise or silently do nothing: a missing `YEARS` table is
an ERROR line before the seed maths (the maths then reads 0), and a press with no window logs
"no journal window" instead of throwing on `JournalWindow.GetControl` (rule 12). A missing table for a
non-BG2 game is a real risk here, because `YEARS` ships per game.

Pinned by `r2006-iwd2-guijrnl.test.js` (6): the resolver for `iwd2`/`bg2`/`bg2ee`, `InitJournalWindow`'s
seed + event proxy + two global hotkeys + first paint from the game's chapter, the `GAMEDAY`/`HOUR`/
`YEAR`/`DAYANDMONTH` stamps with the year roll at day 366, the in-loop repaint counts, the null-entry
skip, both arrows' clamps, and the two named refusals.

## 2026-12-07 — IWD2 builds its own HUD; the pane swap waits for the scripting-id half of AddSubview

Every other GUI file this port has taken from `GUIScripts/iwd2/` differs from its bg2 twin in
details. `iwd2/MessageWindow.py` differs in _architecture_: it takes no window from the host, it
loads the entire bottom HUD — the options pane (which carries the small message area), the portrait
pane stacked above it, and a separate hidden window carrying the large message area
(`iwd2/MessageWindow.py:17–65`) — and its `UpdateControlStatus` (`:67–140`) never resizes a pane. It
**swaps the two text areas between the windows** when a dialogue starts, and fills the speaker's
portrait into the large window while it is up.

**r2007 ports the first half** — `GUIScripts/iwd2/MessageWindow.js` with `onLoad` and the flag half of
`updateControlStatus` — and stops, on purpose, before the swap:

- The three loads, the seven aliases and the cheat-field removal are ported as written, including
  `OptionsWindow.AddAlias("MSGWIN")` (`:27`), which is the whole trick: the options pane _is_ the
  small message window, so `GetView("MSGWIN")` in `updateControlStatus` returns it.
- The portrait pane is `PortraitWindow.OpenPortraitWindow(0, WINDOW_BOTTOM|WINDOW_HCENTER)` (`:43`),
  whose `needcontrols = 0` selects **window 1** of the pack (`PortraitWindow.py:255–260`; window 26
  only for HOW with controls). The port's portrait module splits load from bind, so this file loads
  window 1 and calls `bindPortraitWindow(act, svc, 0)` with the same flag.
- `UpdateControlStatus` reads `GetGUIFlags()` once and keeps the size and the dialog flag apart
  (`:70–73`); a dialogue forces `GS_LARGEDIALOG` and shows the large window (`:78–84`), otherwise the
  large window hides. `MTASize` short-circuits an unchanged size (`:101–102`).
- **The swap is parked, and says so.** `:104–139` does
  `smallMW.RemoveSubview(smallMTA)`, `largeMW.AddSubview(smallMTA, None, largeID)` and
  `AddAlias(..., True)` in both directions. The port has every primitive, but upstream's `AddSubview`
  _replaces_ the view's scripting ref with the new id, while `registerScriptableControl` adds a second
  ref — the engine then refuses it (`Alias Control 1 refused: id already taken in that group`) and the
  alias keeps pointing at the old window. A standalone probe of the four-step swap
  (`grb-tmp/r2007-swap-probe.mjs`) reproduces exactly that, so the slice ends with a named ERROR line
  instead of half-moving views. Slice 2 is: port the id half of `View_AddSubview` (remove-then-add, as
  `View::AddSubview` does), then the swap, the inventory `MsgSys` overlay (`:86–99`) and the
  portrait-button tail (`:124–138`).
- **The module is not registered yet**, and that is deliberate: `GAME_SCRIPT_MODULES.iwd2.MessageWindow`
  would replace the working shared binder with a file whose half of `UpdateControlStatus` is missing,
  so an IWD2 mount keeps bg2's pane until slice 2 lands. The pin asserts the registry still resolves
  the shared module, so registering early would fail loudly.

Two smaller notes. `UpdateControlStatus` reaches the engine through the global `GemRB` module upstream
and takes no arguments, while the port's dispatcher calls name-resolved functions without a facade —
so the services are bound by `onLoad` into a module global, the same shape the shared
`bindMessageWindow` uses. And `resetIwd2MessageWindow()` also drops the scripting aliases `onLoad`
installed (they are process-global by design), because two HUDs in one process would otherwise find
each other's windows by name; that is test-isolation scaffolding, marked as such.

Pinned by `r2007-iwd2-messagewindow.test.js` (4): the three loads with their position flags, the
aliases and the ids they carry, the cheat field's removal and the scrollbar's resize flags, the
portrait pane's frame shift, the dialog flag's effect on the large window in both directions, the
named swap gap, the unbound refusal, and the "not registered yet" switch.

## 2026-12-07 — `View_AddSubview` takes the id, so a control can change windows

IWD2's HUD moves a control from one window to another and passes the _new_ scripting id with it:
`largeMW.AddSubview(smallMTA, None, largeID)` (`iwd2/MessageWindow.py:116`, mirrored at `:120`). That
id is upstream's optional third argument to `View_AddSubview` (`GUIScript.cpp:1009–1085`), and the
port ignored it — the binding took `(superView, subView, sibling)` only. **r2008 adds it.**

What upstream does with it (`GUIScript.cpp:1045–1066`): after `AddSubviewInFrontOfView`, a control with
an id gets `RegisterScriptableControl(subView, id)` — a **new** ref under the given id, while the old
ref stays registered (it lives in the previous window's group, and Python objects may still hold it).
The port cannot keep that twin: `registerScriptableControl` → `assignScriptingRef` refuses an id that
is already taken in the target group (`View.js:986–989`), and in a process whose windows are not
registered as scripting windows (`registerScriptableWindow`) both refs land in the same generic
`control` group, so the new one is refused outright — the alias then keeps pointing at the old window
and the HUD would half-swap. The probe under `grb-tmp/r2007-swap-probe.mjs` shows exactly that
(`Alias Control 1 refused: id already taken in that group`).

So the port **replaces** the ref: `registerScriptableControl(subView, id, subView.firstScriptingRef())`
— one ref per view, carrying the new id in the new group. Recorded as a deviation with its reason: the
port has no scripting objects that outlive the move, a stale ref has no reader, and the refusal it
causes is worse than the missing twin. This is `View.cpp:894–912`'s `ReplaceScriptingRef`, which the
C++ side already has for the `__DEL__` branch of the same binding.

With that, IWD2's HUD body is finished and pinned: the pane swap in both directions, the inventory
`MsgSys` overlay (`createTextArea(0x0fff0000, x+3, y+3, w, h, "NORMAL")`, its whitish colour, the
`msgta` background and the main area hidden behind it), and the dialogue portrait tail (locked button,
`NO_IMAGE` when nobody is talking, else the speaker's sprite). Two things are deliberately _not_ done:
the module is still not in `GAME_SCRIPT_MODULES.iwd2` — the host builds the bottom HUD through the
shared binder, and wiring is a host change, not a port one — and the pin asserts that switch, so
flipping it is a deliberate act next round rather than a silent one.

Pinned by `r2007-iwd2-messagewindow.test.js` (5, up from 4): the three loads and their aliases, the
dialog-flag visibility pair, the swap with both areas found in their new windows and the portrait
button locked, the no-op on an unchanged size, the scroll-to-bottom on leaving a dialogue, the
inventory overlay (one created area, `MsgSys` 1 aliased, the main area hidden, `MTASize` untouched by
that branch), the unbound refusal and the still-shared registry.

## 2026-12-07 — the `View_AddSubview` id, pinned at the binding

r2008 changed the binding to honour upstream's optional id; r2009 pins it where the law lives
instead of only through IWD2's HUD. Four cases in `r2009-view-addsubview-id.test.js`:

- **no id** (`GUIScript.cpp:1045–1053`): the view moves and keeps the ref it had — same object, same
  `controlId`, still reachable by name;
- **with an id** (`:1054–1066`): the move happens, the view answers to the new id, one ref carries it,
  the old id no longer reaches the moved view, and no alias-refusal line appears — the refusal is what
  the previous "add a second ref" shape produced, so its absence is the pin for the replace decision
  r2008 recorded;
- **`-1`** (`:1016–1018`): upstream's sentinel for "no id" changes nothing;
- **a missing view**: the named refusal every binding gives (rule 12).

Two facts about the engine worth writing down, because both cost time to find and neither is obvious
from the names: a `Window` parents its controls through `window`/`controls`, not through
`subViews` — `subViews` is the draw list, which for a window holds its content view; and the
scripting registry (`ScriptEngine.GUIDict`) is process-global, so a test that moves views by name
must clear it per case or a previous case's ref answers `GetControl`.

## 2026-12-07 — IWD2's inventory starts with a transposition table

`iwd2/GUIINV.py` opens with a puzzle worth stating before any code: the game's five ground-item
buttons are authored **transposed**, with one outlier, and the real order hides in the CHU's `Cycle`
field (`:26–31`). The table is `68→68, 69→70, 70→72, 71→69, 72→71, 81→81`; control 66 is the ground
scrollbar and 81 is its own slot. **r2010 ports slice 1** of the file — that table with a
`horizontalSlot(id)` lookup, the IWD2 paperdoll stance, `ChangeWeaponPressed` and the quick-slot law —
and leaves the window itself for the following slices.

Two decisions inside the small slice:

- **`PaperDoll.StanceAnim = "G11"` is a call, not an import side effect.** Upstream assigns the module
  global when `GUIINV.py` is imported (`:23`), and every later `GetActorPaperDoll` appends it. The port
  imports every GUI module once at boot, before a game type exists, so assigning at import would put
  IWD2's stance on a BG2 paperdoll. `applyInventoryStance()` sets it, the value is the same constant,
  and the window slice calls it when an IWD2 mount opens — the same pattern `Appearance` (r2000) uses
  for its stance.
- **The quick-slot state is painted twice, on purpose.** `UpdateInventoryWindow` writes
  `SetVar("Equipped", Equipped)` and calls `SetVarAssoc("Equipped", i)` on the four radios
  (`:150–156`), and _then_ loops again to `SetState` exactly one of them (`:157–161`) — upstream's own
  comment calls the radios "eeh, radio buttons" because the association alone does not settle their
  visual state after the variable is rewritten. The port keeps both loops and pins both: the variable
  write, each binding's `varName`/`value`, and the single `SELECTED` on row `Equipped` with the other
  three merely `ENABLED`. Collapsing the loops would look correct and would leave the previously
  selected radio lit.

The two refusals are the port's (rule 12): `ChangeWeaponPressed` with no selected PC names it instead
of throwing on the actor, and a missing radio in 109–112 is logged per control and skipped, where
upstream would raise `AttributeError` and lose the rest of the loop.

Pinned by `r2010-iwd2-guiinv-slice1.test.js` (5): the table cell by cell plus the two non-slots, the
stance, the `-1` weapon change with its refusal, the quick-slot write/bind/paint triple, and the
missing-radio refusal.

## 2026-12-07 — reading the call graph before the next inventory slice

No code this round: the reading that decides the next one. `iwd2/GUIINV.py`'s `RefreshInventoryWindow`
(`:172–265`) looks like straight-line label painting, but its ground-slot loop installs three shared
callbacks per button — `InventoryCommon.OnDragItemGround` and, on right/shift/double press,
`OpenGroundItemInfoWindow`/`OpenGroundItemAmountWindow` (`:238–250`). Of those, `OnDragItemGround` and
the amount window are ported (`InventoryCommon.js:601` `openItemAmountWindow`); **the info window is
not** — it is `DisplayItem` (`InventoryCommon.py:369–381`), which is `UpdateItemDisplay`
(`:383–470`), the item-description window with its own seven strrefs, per-itemtype layout and
identification state.

So the remaining inventory work is not "three more scenes of the same window": it is one shared seam
first. The plan's slice order is rewritten accordingly — item-description window, then
`InitInventoryWindow`, then `RefreshInventoryWindow` — because porting the refresh first would mean
either calling a function that does not exist or writing a throwaway description pane that the real
`DisplayItem` would then replace, which is exactly the "port a stand-in, then delete it" churn rule 13
tells us to avoid. Slice 1's `horizontalSlot` lookup and `applyInventoryStance` are the pieces the
init slice will consume.

## 2026-12-07 — the description window is six helpers, and five of them are missing

r2011 said the item-description window was the next slice. Reading its body before writing it (`r2012`)
says it is a cluster. The text half is already done — `getItemDescription` and its three IWD2 usability
helpers were ported with the shared file (`InventoryCommon.js:744,768,809,855`) — so the remaining code
is `DisplayItem` (`InventoryCommon.py:369–381`) plus `UpdateItemDisplay` (`:383–520`). The second one
installs six actions on its buttons, and the port has exactly one of them:

| action                                               | upstream | port        |
| ---------------------------------------------------- | -------- | ----------- |
| `ReadItemWindow`                                     | `:897`   | present     |
| `ConsumeItem`                                        | `:872`   | **missing** |
| `OpenItemWindow`                                     | `:953`   | **missing** |
| `DialogItemWindow`                                   | `:960`   | **missing** |
| `IdentifyItemWindow`                                 | `:996`   | **missing** |
| `AbilitiesItemWindow`                                | `:1036`  | **missing** |
| `ItemPress` (the closure factory all six go through) | `:363`   | **missing** |

Writing `UpdateItemDisplay` now would mean shipping it with five dead buttons and a stand-in `ItemPress`,
i.e. exactly the port-then-delete churn rule 13 forbids; disabling them instead would ship a window that
looks finished and silently does nothing, which rule 12 forbids. So the slice splits: **3a** the four
simple tails (`ItemPress`, `ConsumeItem`, `OpenItemWindow`, `DialogItemWindow`), **3b** the two real
windows (`IdentifyItemWindow`, `AbilitiesItemWindow`), **3c** `DisplayItem`/`UpdateItemDisplay` on top.
The plan carries the table and the order; this note is the reason the order exists.

## 2026-12-07 — a dependency census must search behaviour, not `export function`

r2012 concluded that five item helpers were missing, from a search for `export function <Name>`. r2013,
about to port them, found every one: `ItemPress` (`InventoryCommon.js:882`), the `ConsumeItem` body
(`:963`), `dialogItemWindow` (`:1222`), `openAbilitiesWindow` (`:1232`) and `openErrorWindow` (`:1211`).
The port keeps such helpers **private behind its exported windows** — the shared file exports the
windows a GUI script loads, not the pieces they call — so an export-keyword probe systematically
over-reports what is missing. `OpenItemWindow` is the extreme case: there is nothing to port, because
the port calls `PY_BINDINGS.EnterStore` where upstream calls `GemRB.EnterStore` (`:498`).

Recorded as `disproven` row FA-12 in [`found-issues.md`](../found-issues.md), with the corrected picture:
the only genuinely absent pair is `DisplayItem` + `UpdateItemDisplay`, the description window's own
body, whose buttons now all have their targets. The rule for every later census: look for the
_behaviour_ — the call site, the comment, the binding — never for the export keyword. Two of this
session's rounds were spent on the wrong side of that mistake, which is why it is a ledger row and not
just a plan edit.

## 2026-12-07 — the description window was never missing, only renamed

Chasing the `IE_INV_ITEM.IDENTIFIED` constant instead of the function name found
`openItemInfoWindow(svc, button, ground)` (`InventoryCommon.js:891`) — the item-description window,
already ported, with a header that cites `InventoryCommon.py:376–553, 571–603` and says "BG2". Upstream
splits that window in two: `DisplayItem` (`:369–381`) computes the itemtype from the identified flag
and the ground flag, and `UpdateItemDisplay` (`:383–520`) paints it. The port folded both into one
exported function named after the _other_ entry point (`OpenItemInfoWindow`, `:571`). So three rounds
of "missing" reports were chasing naming, not absence — FA-13 `disproven`.

What that changes is the next action, not its size: IWD2's right-press info window is _assumed_
correct until the three game branches upstream's body carries are read against the port's single body —
the description icon is skipped for IWD1/IWD2 (`:439–446`), the container button is 24891 on IWD2/HOW
but 44002 on BG2/EE (`:512–517`), and spell learning is gated by `IE_LEVELMAGE` on IWD2 instead of by
`"MAGE"`/`"BARD"` in the class name (`:502–508`). Those three are the whole remaining work for slice
(3); if the port's body has them, the slice closes with a pin and no code, and if it lacks them the fix
is three small branches inside one function.

The census rule from FA-12 earned its keep immediately: the behaviour was found by grepping the
_constant_ the function uses, which is what "search the behaviour" means in practice.

## r2015 — the coverage read closed slice (3), and the container arm's host hook went with it

The r2014 hand-off named the next action: read the port's single `openItemInfoWindow` body against the
three game branches upstream's `UpdateItemDisplay` carries. Done, and the answer is "all three present":
the description icon is gated `!isIWD1 && !isIWD2` (`InventoryCommon.js`, `InventoryCommon.py:439–446`),
the container caption is 24891 on IWD2/HOW, 44002 on BG2/EE and the literal fallback otherwise
(`:508–514`), and spell learning is `pc.getStat(IE_LEVELMAGE) !== 0` on IWD2 versus the class-name test
elsewhere (`:457–469`). Two of the three had no pin, so slice (3) closes on two new ones — INV-16 (the
icon gate) and INV-17 (the IWD2 stat gate, contrasted with a BG2 PC whose `IE_LEVELMAGE` is 0 and whose
class table says `MAGE`) — rather than on another read.

Reading the container arm for that pin is what surfaced the round's real finding. The press was
`svc.openBag(entry.ItemResRef, pc)`, and `openBag` exists nowhere in `packages/engine`: it was a hook
`apps/game` supplied. Upstream has no such hook — `OpenItemWindow` (`InventoryCommon.py:953–958`) is
`GemRB.EnterStore(ResRef)`, i.e. `Interface::SetCurrentStore` plus `EF_OPENSTORE` (`GUIScript.cpp:7047–7060`),
and `HandleEvents` is what turns that flag into GUISTORE's `OpenStoreWindow` (`Interface.cpp:773–776`).
A host hook standing in for that chain is precisely the rule-13 shape the project forbids: it worked in
the browser and threw a `TypeError` everywhere else, and it quietly skipped the event-flag law. Both call
sites now go through a ported `openItemWindow(svc, entry)`; the host's `openBag`/`onOpenBag` pair is deleted.
The host flag it carried (`inventoryMode`) was redundant by upstream's own measure: `GUISTORE.py` asks the
`WIN_INV` view whether the store was opened from the inventory, which the port already does at
`GUISTORE.js:498,2030,2107` (`svc.inventoryMode ?? Boolean(view("WIN_INV", svc))`).

Two smaller consequences, both rule-driven. `Interface::SetCurrentStore` gained a WARNING when the store
resref does not resolve (`Interface.cpp:3527` is silent upstream; rule 12 wants the resref named), and the
`ItemPress` ordering test in `gui-item-description.test.js` moved off the deleted seam onto the real one
(current store + `EF_OPENSTORE`), because a pin on a host hook dies with the hook — the reason to pin the
engine call chain instead. FA-14 records the finding; INV-15 is its pin.

## r2016 — the IWD2 inventory window, and the three laws it turned out to need

`iwd2/GUIINV.py` was a slice-1 stub: the transposition table, the stance and the four-weapon change, with the
window itself promised "in the next slices". This round is that promise — `InitInventoryWindow` (`:32–129`),
`UpdateInventoryWindow` (`:139–167`), `RefreshInventoryWindow` (`:172–264`) and both loaders (`:169–170`), and
the module is now registered in `GAME_SCRIPT_MODULES.iwd2` so `runGUIScript("GUIINV", …)` reaches it.

Writing it from the oracle rather than from the bg2 module was the point. The IWD2 window is _not_ bg2's with
a flag: the six ground controls are authored transposed (68→68, 69→70, 70→72, 71→69, 72→71, 81→81) and the
refresh undoes it through `min(5, mapped - 68)`; they get no `STONSLOT` sprites at all; there are four colour
pickers (62/63 clothing, 82/83 hair/skin) instead of two; the portrait is its own control (84), not part of
the paperdoll block; the pack's sliver of an info label (`0x1000003f`) is _removed_ and the window shrunk by
167 pixels so the baked-in background cannot show; every slot gets `SetFont("NUMFONT")`; the four
quick-weapon radios (109–112) are IWD2's alone; and the ground scrollbar's clamp is a two-column law,
`max(0, (Count - 6 + 1) // 2)`, where bg2's is a one-column `count - 4`. Two functions with the same names
in two packs, six different laws. That is exactly why rule 15 keeps the packs apart.

The dependency chain produced the round's findings, both of the same shape: a seam called by its _Python-side_
name, made optional with `?.()`, silently answering zero on every real boot. `UpdateQuickSlots` read
`pc.getEquippedQuickSlot()`, a method `Actor` never had (only `setEquippedQuickSlot`), so the `Equipped`
variable was always 0 and the first radio always painted selected; behind it, the `GemRB.GetEquippedQuickSlot`
binding had dropped upstream's `NoTrans` arm entirely — the quick-index map through `PCStats.QuickWeaponSlots`
and the `core->FindSlot` tail (`GUIScript.cpp:11004–11028`). `IDLUCommon.GetRace` read `svc.GetPlayerStat`;
the facade publishes `getPlayerStat`, so IWD2's race id was 0 for everyone — invisible until something consumed
it, which this round's `GetActorPaperDollIWD2` does. Both are FA-15/FA-16 in the found-issues ledger, both fixed
with the pinning test in the same commit. The lesson joins the lessons-learned family started by the
loaded-seam work: a `?.()` on a facade name is a silent zero, and the only defence is a test that asserts the
_value_, never the absence of a throw.

`GetActorPaperDoll`'s IWD2 arm (`PaperDoll.py:85–115`) is ported in the same round because the refresh cannot
paint a paperdoll without it: the derived animation id (0x6000 + `avprefr` RACE + `avprefc` PREFIX + `avprefg`
row, with the packed-subrace `ID >> 16` re-base through `racetext`), the `avatars` `AT_1` lookup and the
elven `CEMB1` fallback, which upstream _prints_ and the port logs at ERROR (rule 12). The CommonTables guard
is a stated port addition: upstream would raise `AttributeError` on the unloaded global, and a window opened
before chargen's `Load()` should paint the fallback rather than throw out of a GUI script.

Known follow-up, not a defect of this round: the interim host HUD still imports the bg2 module's
`initInventoryWindow`/`updateInventoryWindow` directly (`apps/game/gui-window.js`), so its own inventory pane
stays bg2-shaped even on IWD2 until the CHU window path replaces that mirror. The engine now has the right
law; the host projection is the part that has not moved yet, and it is recorded here rather than papered over.

## r2017 — IWD2's spellbook opens with its book model, not with a window

The spellbook window was the largest untouched GUI module in the tree — eleven hundred lines of Python
across the shared `GUIScripts/GUISPL.py` and `iwd2/GUISPL.py`, with no `GUISPL.js` anywhere, so the
`Spellbook GUISPL ToggleSpellBookWindow` keymap row in `unhardcoded/shared.js` resolved to nothing. Landing
it in one round would have meant porting six windows and their memorisation transactions at once, which is
how a parity round turns into an untestable blob. So the split follows the module's own seam: this round is
the _model_ the window paints from, and the next ones are the window, then the memorise/remove/info windows.

What landed: `BookNames` (`:18`), `GetActiveSpellBooks` (`:73–74`), `GetBookType` (`:79–82`),
`GetMemorizedSpellsCount` (`:243–253`), the two list wrappers (`:255–259`) and `UpdateSpellBooksRow`
(`:111–126`) — the four-radio book selector in full. Plus `Spellbook.GetKnownSpellsLevel`
(`Spellbook.py:105–119`) in the shared module, because the port had the whole-book `GetKnownSpells`
(`:75–91`) and the memorised list (`:127–148`) but not the level-scoped listing the window's right column
reads; that is a missing sibling, not a second implementation of the same thing.

Two details are worth stating because they are exactly the kind a mechanical translation gets wrong.
`GetActiveSpellBooks` probes `GetMemorizableSpellsCount(pc, type, 0)` — the arguments are (PartyID,
SpellType, **Level**), so this asks for _level 0_ of each of the eight book types with `Bonus` left at its
default, not "any level" and not "type 0". The test pins the full argument triple for all eight types, so a
future refactor cannot quietly turn it into a level-1 scan. And `GetMemorizedSpellsCount` floors each stack
at one: a fully depleted spell still occupies a page (`max(MemoCount, 1)`), which is why neither `len()` nor
a plain sum of counters is correct.

Where Python would raise mid-redraw — `GetBookType` indexing the active list with an out-of-range
`SelectedBook`, `UpdateSpellBooksRow` looking up a radio the pack does not have — the port logs the named
refusal and keeps painting (rule 12), the same contract the rest of the GUI ports use.

The module is deliberately **not** registered in `GAME_SCRIPT_MODULES.iwd2` yet: it has no `OnLoad`, no
`ToggleSpellBookWindow` and no window, and `runGUIScript`'s missing-function WARNING is the honest behaviour
until the window slice lands. That is the next round: `InitSpellBookWindow` (`:21–65`),
`NewSpellBookWindow` (`:67–71`), `UpdateSpellBookWindow` (`:128–242`), `SelectedNewPlayer` (`:84–96`),
`SpellBookCycle` (`:102–109`) and the two loaders (`:99–100`).

## r2018 — IWD2's spellbook window, and the unsigned range that was collapsing it

The window half of `iwd2/GUISPL.py` now exists in `GUIScripts/iwd2/GUISPL.js`: `InitSpellBookWindow`
(`:21–65`), `NewSpellBookWindow` (`:67–71`), `SpellBookCycle` (`:102–109`), `SelectedNewPlayer` (`:84–96`),
`UpdateSpellBookWindow` (`:128–242`), the three sub-windows (`:261–297` info, `:325–348` the remove page) and
the memorisation transactions (`:298–324` memorise, `:350–361` remove, `:362–381` unmemo). With that the
module answers `OnLoad`, `ToggleSpellBookWindow`, `OpenSpellBookWindow` and the rest, so it is registered in
`GAME_SCRIPT_MODULES.iwd2` and the `Spellbook GUISPL ToggleSpellBookWindow` row of
`unhardcoded/shared.js:754` finally resolves — before this round the keymap entry pointed at a module that did
not exist.

**One real bug fell out of pinning it.** `Control_SetVarAssoc` takes its range as two _unsigned_ ints
(`GUIScript.cpp:1858–1861`, `PARSE_ARGS(… "OOO|II" …)`), and `UpdateSpellBookWindow`'s last statement is
`ScrollBar.SetVarAssoc("SpellTopIndex", SpellTopIndex, 0, known_cnt - 8)` (`GUISPL.py:241`). On a book with
three known spells that is `max = -5`, which upstream wraps to `0xfffffffb` before `Control::SetValueRange`
→ `Control::SetValue` → `Clamp(value, 0, 0xfffffffb)` leaves the scroll position alone. The port passed the
signed `-5` straight into `bindDictVariable`, so `Clamp(1, 0, -5)` collapsed the scrollbar to 0 — on every
book page shorter than eight spells the known-spell column silently jumped back to the top, and the
`SpellTopIndex` binding then mirrored that 0 into the dictionary. `controlSetVarAssoc` now wraps both bounds
with `>>> 0` exactly as the C binding does, and the test pins `[0, 0xfffffffb]` for the three-spell page.

The same `BindDictVariable` tail (`Control.cpp:190–192`: `GetDictOp() == BitOp::SET` ⇒ `UpdateDictValue()`)
explains a behaviour that looks like a port bug and is not: `InitSpellBookWindow` binds the book radios and
the level radios with `SetVarAssoc(…, i)` for `i` from high to low, so each bind mirrors _its_ value into the
dictionary and both `SelectedBook` and `SpellBookSpellLevel` end at 0 after `Init`. That is why upstream
re-sets the level explicitly in `NewSpellBookWindow` (`:70`) and why `UpdateSpellBooksRow` has to _re-read_
`SelectedBook` instead of remembering it — the window always opens on the first book and the first level.
The tests do what the player does: set the variable after the window exists.

Two smaller facts pinned so they do not get "fixed" later. The memorised page never writes a value onto its
slots (upstream sets icon, tooltip, both press handlers and the counter label only), so `UnmemoSpell`'s
`Complete` callback reads the animation control's _unset_ value and `GemRB.UnmemorizeSpell` refuses with
`Spell not found!` (`GUIScript.cpp:8749–8752`) — the port keeps that refusal and the test asserts the
GUIScript-owned message rather than inventing an index. And `GemRB.MemorizeSpell`'s `enabled` defaults to 0
(`GUIScript.cpp:8700`), which the screen passes through untouched; `spellbook.memorizeSpell(ks, 0)` is the
faithful call, not `false`.

## r2019 — IWD2's own bottom HUD, wired through the game directory

The last unwired IWD2 script was `MessageWindow`, and it was unwired in a way that reads as correct until you
follow the import: `iwd2/Game.py` does `import MessageWindow` and then `MessageWindow.OnLoad()`, and GemRB
puts the game's own `GUIScripts` dir _before_ the generic one on `sys.path` (`GUIScript.cpp:13232–13245`), so
inside that file the name is **`iwd2/MessageWindow.py`** — the module that loads the whole bottom HUD itself
(windows 0, 1 and 7, and the two text areas it swaps on a dialogue) instead of binding bg2's already-mounted
pane. The port's `iwd2/Game.js` imported `../MessageWindow.js` explicitly, and `GAME_SCRIPT_MODULES.iwd2` had
no `MessageWindow` entry, so an IWD2 boot loaded GUIW **window 12** — the very pane the host mounts for bg2 —
and IWD2's own three windows never existed. `Interface.cpp:752`'s name-resolved `UpdateControlStatus` would
have run the shared body for the same reason. FA-18 in `found-issues.md` records it.

The fix is the seam's own law applied to JS imports: `iwd2/Game.js` now imports the sibling
`./MessageWindow.js`, and the registry names that module under `iwd2`, so both the `import` and the
`RunFunction` resolve the way upstream's `sys.path` does. The pin
(`r2019-iwd2-message-window-wiring.test.js`) asserts the resolution for iwd2 _and_ for bg2/bg2ee/bgee (which
must keep the shared binder), the `EnterGame` call order, and the contrast that matters — the shared module
asks for window 12, the IWD2 one for window 0 — so the two paths can never quietly converge again. `r1966`'s
assertion had pinned the shared window, which was the bug written down as a law; it now pins IWD2's options
pane and says why.

Two notes on the `MessageWindow` module's facade use, for later rounds. It reads `svc.windowPack()`, while the
shared binder reads `svc.getWindowPack() ?? svc.pack`; the boot's facade publishes **both** names
(`boot.js`'s `windowPack` and `getWindowPack`), so the IWD2 body works on a real boot, but a test facade that
offers only one of them gets an empty pack and the module's own named ERROR — which is how this round noticed.
And the IWD2 body keeps its own module state (`mtasize`/`smallID`/`largeID`) plus the windows it loaded,
because `UpdateControlStatus` takes no arguments upstream; `resetIwd2MessageWindow()` exists for test
isolation only and drops the aliases with it, since `View::AddAlias` is process-global
(`ScriptEngine.cpp:11`).

With this, **42 of 42 `GUIScripts/iwd2/*` files are ported and wired**. The other two IWD2 loose ends are not
work: the `openItemInfoWindow` coverage read is closed with evidence (INV-14/INV-16/INV-17 already pin the
three IWD2 branches, 13/13 green), and `CRE V2.2` needs one byte sample from a real IWD2:EE install.

## r2020 — PST's engine tables are vendored, and the vendorer learned to skip directories

Phase 8's first step needs no game data: GemRB ships `unhardcoded/pst` (305 entries, 1.4 MB) as the
lowest-priority resource source every PST mount receives, exactly like the `bg2ee`/`bg2`/`iwd2`/`shared` sets
vendored earlier. It is now `data/unhardcoded/pst.js` — **304 files, 527 KB of source** (164 `.pro`, 64
`.2da`, 43 `.spl`, 19 `.vvc`, 4 `.ids`, 3 `.chu`, 2 `.bmp` and one each of `.bcs`/`.cre`/`.ini`/`.eff`/`.mos`)
— and `UNHARDCODED_BY_TYPE` carries the `pst` key, so a pst mount gets it plus `shared`
(`Interface.cpp:393–402`). Same licence reasoning as r1961: these are GemRB's own engine-distribution files,
not extracted game bytes, and the sanction is the `unhardcoded/` exception in README "Upstream GemRB".

The 305th entry is a `source/` **directory** (upstream's own `baldur.baf`), and the vendorer had always
assumed a flat directory — every set vendored so far is flat. It now collects `Dirent`s, keeps only files and
logs the skip, because a directory is not a resref `ResourceManager` can open (LB-3 in `found-issues.md`).
Two things worth remembering for the next set: the generator's output is not Prettier-shaped, so a
regeneration reformats the neighbouring `bg2.js`/`bg2ee.js`/`iwd2.js` wholesale until `biome check --write`
runs over `src/data/unhardcoded/` — after which those three come back **byte-identical**, which is the
neutrality check I used before staging anything; and `pst`'s set includes four game-resource-shaped entries
(`baldur.bcs`, `dmhead.cre`, `wmmos2b.mos`, `MPALETTE.bmp`) that upstream ships inside `unhardcoded/`, so they
are covered by the same sanction. If a PST boot ever shows they are the retail game's own bytes rather than
GemRB's, they are a one-line allowlist away from being dropped.

Deliberately **not** vendored: `override/pst`'s seven files. Four are plainly game resources (`ar1200.ini`, a
map INI; `cannon.mve`, a movie; `spwi506.spl`, a spell; `wmmos1.mos`, art) and would break rule 2 outright;
the other three (`efftext.2da`, `drmtxt2.2da`, `rndtreas.2da`) are engine tables that will be needed once
the PST milestone starts, and they get their own allowlisted row then — the same shape as IWD2's
`["iwd2", …, ["drmtxt2.2da", "efftext.2da", "skillrac.2da"]]` (r1961). Recording the split now keeps the
"game bytes never enter git" line exactly where AGENTS.md puts it.

What this does **not** do: no PST code reads these tables yet, and the milestone's own items (the GAM
BESTIARY block behind `GetBeastsINI`, the `REVERSE_DOOR` baseline, the maze runtime, PSTOpcodes depth) are
untouched. It is the mount, not the game.

## r2021 — Phase 8 opens: PST's endgame, and a plan that was older than the code

Before porting anything under Phase 8 I measured the three items the plan still listed as open, because the
last few Planes of this file taught that a stale line costs a future round a re-audit. All three were already
in the port and already pinned: the GAM **BESTIARY** block (`BESTIARY_SIZE` 260 at `Game.js:75`, the
`GetBeastsINI` gate, the read at `GAMImporter.js:986–993` and the write with upstream's PST early return at
`:1332–1339`, with `gam.test.js:341–367` pinning even upstream's four-byte-early read), the **PST maze** (the
`Game.h:138–193` layouts, the 26-byte GAM records vs the 28-byte stride, and all five bindings, pinned by
`r1518`/`r1720`) and the **`REVERSE_DOOR`/INI-spawn/`AUTOMAP_INI`** trio (`boot.js:4546`, `Map.js:2998`,
`boot.js:1578`). Nothing was re-ported; the plan's items 2 and 3 now say _verified_ with the cites, and
`found-issues.md` carries the clean-area note so a later round skips them (rule 18).

The work of the round is `GUIScripts/pst/QuitGame.js`, the first of PST's 21 GUI files. It is the clearest
example yet of why the per-game tables exist: bg2's `QuitGame` quits and picks DemoEnd/Start by `QuitGame3`,
iwd2's hands off to GUIWORLD's death window in twelve lines, and PST's _owns the whole chain_ — the four movies
(`["", "T1DEATH", "T1ABSORB", "FINALE", "CREDITS"]`) with `QuitGame1`/`QuitGame2` each played when the variable
is **set** (so a set 0 plays the empty entry — `is not None`, not truthiness), then `QuitGame3` choosing between
its own `DeathWindowEnd` (pause, window 25, the var itself as the reason strref in label 0x0fffffff, Done
17237, `GAMEWIN` disabled) and the credits-and-quit tail. Two port-side additions, both rule 12: an
out-of-range movie index is a named ERROR instead of upstream's IndexError, and each missing control on window
25 logs instead of throwing.

It also opens `GAME_SCRIPT_MODULES.pst` — the second per-game overlay, with `QuitGame` as its first entry — so
PST scripts now resolve by GameType through the same `sys.path` law as IWD2's (GUIScript.cpp:13232–13245). The
pin checks the overlay's resolution (pst → this module, iwd2 → its hand-off, bg2/bg2ee still shared, and a
non-overridden name falling through to the generic table), the two `is not None` movie plays, the falsy
`QuitGame3` tail, the death-window branch including Done's hotkey and press, and the out-of-range refusal.

The remaining PST files, in the order the milestone will need them: `Game` (the boot entry), `Start` (PST's own
main menu), `Maze` (the only game with the maze screen), then the record/inventory/book/map/journal/world
overlays, and last the small ones (`Clock`, `FloatMenuWindow`, `NewLife`, `Autodetect`). `Maze.py` is the one to
watch: it is the consumer that gives the five maze bindings their meaning, and its `GetMazeEntry` field use is
where the port's in-memory valid/accessible ordering (file order, not the struct's declaration order) will
finally be exercised — both orders are observationally identical today, because upstream's GAM reader and
writer use the same order and `SetupMaze` writes both fields the same, but `Maze.py` is the file that will prove
it or break it.

## r2022 — PST's clock dial: same names as the shared one, none of the law

`pst/Clock.py` and the shared `GUIScripts/Clock.py` both export `CreateClockButton`/`UpdateClock` and share
almost nothing else, which makes the pair a good test of the per-game overlay: bg2/iwd2's dial animates `CGEAR`,
drops a `CDIAL` hand to `(Hours+12)%24` and pauses on press; PST's animates `WMTIME` on the actions pane,
**unpauses** on press (`GamePause(2, 0)`), and publishes the time as three tokens instead of drawing it —
`CLOCK_HOUR`, `CLOCK_MINUTE` (`'%02d'`) and `CLOCK_AMPM`, derived from game seconds as
`(t % 7200) // 300` hours and `(t % 300) // 5` minutes, so a game day is twelve displayed hours of five
displayed minutes each. Noon and midnight both fold to `0` because that is what upstream's arithmetic does
(`if hours >= 12: ampm = "PM"; hours -= 12`), and the port keeps it rather than "fixing" the reading.

Two details are pinned because they are the kind a translation flips. `SetFlags(IE_GUI_BUTTON_PICTURE, OP_SET)`
**replaces** the flag word (so the button's constructor `SOUND` bit is gone, and the dial relies on the
Picture branch alone), not ORs into it. And `UpdateClock`'s `WIN_TOP` test is what makes the return-to-game
button live: it is `ENABLED` only while a top window is up, `DISABLED` otherwise — the port's test asserts both
sides rather than only the interesting one.

The module is a leaf, which is why it came before the HUD that uses it. `pst/MessageWindow.py` (116 lines) is
next: it loads the three bottom windows itself, needs this dial for `SetupClockWindowControls`, and pulls in
`ActionsWindow`/`MenuWindow`/`PortraitWindow` (shared, already ported) plus `pst/GUIWORLD.py` — so the order
from here is `MessageWindow` only after `GUIWORLD`, and `Game` after both (`pst/Game.py` does
`import MessageWindow`, which resolves inside PST's own dir: the r2019 lesson).

One more thing found and _not_ yet fixed, because it belongs with `pst/Game.py`: `runGUIScript` in `boot.js`
special-cases `Game` as `fn(guiScriptSvc())` and drops the arguments. That is fine for `EnterGame`, but
`Actions.cpp:3034–3081`'s `RunFunction("Game", "CheckKarachUpgrade", params)` passes three parameters
(`globalID`, `moraleDelta`, `0`), so when PST's `Game.js` lands the special case must become
`fn(guiScriptSvc(), ...args)`. Same round will need `GemRB.Roll` on the facade — `pst/Game.py`'s
`CheckKarachUpgrade` rolls `Roll(1, 2, 0)` to pick `dak082`/`dak083`, and `guiScriptSvc` publishes no `roll`
today even though `Interface.roll` exists and three other service objects already expose it.

## 2026-12-07 · r2023 — PST's portrait pane, and the three bindings it proved were missing

`GUIScripts/pst/PortraitWindow.py` (171 lines) is the third PST script. It is GUIWORLD:1 — the window the
shared `PortraitWindow.py` also claims — but PST's pane is a different mechanism: six slots whose
`portrait` var association (`SetVarAssoc` at `:18`, `Control.cpp:190–203`) makes `Button.Value` the party
index, the Rest press, per-slot digit hotkeys (`chr(ord('0') + pcID)`), the two green/yellow inset borders,
and one HP bar per slot.

The bar is the interesting part and is now pinned from both sides. `UpdatePortraitButton` (:132–171) makes a
`FILLBAR` picture whose clipping is the HP ratio and whose colour walks red→green
(`r = int(255 * (1 - ratio))`, `g = int(255 * ratio)`), and per slot chooses between that clipped picture and
the plain `"hp / max"` text through one bit of the `Health Bar Settings` dictionary variable — `OP_OR` with
the bit set, `OP_NAND` with it clear, so the flag toggles one bit rather than replacing the word. A slot with
no portrait hides its button, its animation and its bar outright (:135–140), and a bar with no maximum is
empty (`ratio = 0.0`) while an over-full one clamps to 1.0.

The animation is PST's own trick. There are two portraits per character — `PPPANN` (still) and `WMPANN`
(animated) — so for the six "alive" cycles the still frame is set as a **one-sprite list animation** whose
frame time is a random `500 + 500 * randint(0, 19)` ms, and its `OnAnimEnd` re-arms a second phase that rolls
`randint(0, 29) == 0` (one in thirty) to swap in `cycle + 1`, the animated partner, before re-arming the whole
update again. Cycles 6–9 (panic, petrified, helpless, dead) are single non-animated cycles that play once and
drop the chain. The precedence is dead → helpless → petrified → panic → poisoned → hurt → alive, and the test
cases the overlaps (dead wins over panic+poisoned) instead of only the disjoint states.

**The port's own gaps, not the script's.** Three things had to be added to make a faithful port possible,
recorded as FA-19 in `found-issues.md`:

- `GemRB_Button_SetAnimation`'s **sprite-list** form (`GUIScript.cpp:3583–3650`, the list branch
  `:3610–3619`) did not exist — `setAnimation` took a resref only. Upstream builds an `Animation` over the
  sprites with `fps = frames.size() / (cycle / 1000.0)`, i.e. the second argument is a **duration in
  milliseconds**, and masks `Animation::Flags::Unused` back out of the stored flags after using it as the
  GAMEANIM selector. `pst/PortraitWindow.py:125` is the only caller in the whole script tree.
- `GetSprite` (`:5650–5700`) and `GameControlLocateActor` (`:3211–3229`) existed only as inline arrows in the
  `GemRB` binding table, so no GUIScript module could import them; they are now named exports with the table
  delegating to them, which is the convention every other ported script already relies on.
- the facade had no `roll`. `GemRB.Roll` (`Interface.cpp:2250–2265`) is the engine-owned RNG and three service
  objects already publish it, but not `guiScriptSvc`. `PortraitWindow.py:118,124` roll twice per repaint.
  `random.randint(a, b)` is inclusive of both ends, so the port calls `roll(1, n + 1, 0) - 1`; the port keeps
  the engine RNG rather than Python's `random` so a headless run is reproducible.

**An upstream overlap kept, not fixed.** `GetControl(6)` is the Rest button (`:41–43`) _and_ pc 1's HP bar
(`:61`, `5 + pcID`). Upstream sets Rest's `OnPress` first and the bar's second, so the bar's handler replaces
Rest's: pressing control 6 in a real PST session flips `Health Bar Settings` bit 0 rather than resting. The
tooltip stays Rest's. The port reproduces the overwrite — reordering it to "make Rest work" would be inventing
behaviour, and the test pins the observed law (tooltip survives, press belongs to the bar, `closeTopWindow`
never fires) so a later round cannot quietly "repair" it.

Order from here is unchanged and now one step closer: `pst/GUIWORLD.py` (104 lines) → `pst/MessageWindow.py`
(116 lines, which is what pulls this pane in through `SetupPortraitWindowControls`) → `pst/Game.py`, where the
`runGUIScript` `Game` special case must start forwarding its arguments for `CheckKarachUpgrade`.

## 2026-12-07 · r2024 — PST's own bottom HUD, and the module cycle it makes with the overlay

`pst/MessageWindow.py` (116 lines) and `pst/GUIWORLD.py` (104 lines) mush together into this round
because upstream makes them a **module cycle**: the HUD does `import GUIWORLD` to wire the formation
button, and the overlay does `import MessageWindow` to reach `MWindow`'s Continue button. Python
resolves that because both only touch the other module's attributes at call time. The port keeps the
cycle rather than inventing a one-way seam — ES module live bindings behave the same way — and
publishes `getMessageWindow()` so the overlay reads the module global through a named import instead
of indexing a namespace object (which the lint rules forbid).

**PST builds its whole bottom HUD itself.** Unlike the shared bg2 binder, which takes the pane the host
already mounted, `onLoad` loads three windows: 0 (`ACTWIN`, bottom-left), 2 (`OPTWIN`, bottom-right) and
7 (`MSGWIN`, bottom-centre, with `WF_DESTROY_ON_CLOSE` _cleared_ so closing it hides rather than
destroys), then calls our `pst/PortraitWindow.OpenPortraitWindow` and shifts that window 16 px left.
Three PST-only laws are pinned rather than assumed:

- **The message text area's flag word is replaced, not OR-ed.** `MessageTA.SetFlags(AUTOSCROLL|HISTORY)`
  passes no opcode, and `SetFlags` defaults to `OP_SET` — so every bit the CHU author put there is gone.
  The port calls `setFlags(..., BitOp.SET)` on purpose; the test asserts an authored bit
  (`SCROLLBARS`) is cleared, which is what makes the assertion worth having.
- **`UpdateControlStatus` resizes nothing.** While `GetGUIFlags() & (GS_DIALOGMASK|GS_DIALOG)` it writes
  `GameGetPartyGold()` into label `0x10000003` and focuses the pane; otherwise it closes the pane. A
  consequence worth writing down: `GS_SMALLDIALOG` is **0** (`GUIDefines.py:177`), so "small dialog"
  can never be observed through that mask — upstream's own blind spot, and the test says so instead of
  looping over a case that cannot exist.
- **The dialog button lives on `MSGWIN` control 0.** `DialogStarted` blanks the text, disables it and
  ORs `IE_GUI_BUTTON_NO_IMAGE`; `DialogEnded` restores strref 28082 and clears the image flag;
  `OpenEndMessageWindow`/`OpenContinueMessageWindow` set 34602/34603 and point the press at
  `CloseContinueWindow`, which copies `DialogOption` into `DialogChoose` and **deliberately leaves the
  window open** (upstream's comment: closing it would flicker).

**`GUIWORLD.py` is the formation picker.** Pack window 27 at the bottom centre: Done at control 13
(strref 1403) closes it, and the thirteen buttons 0–12 carry the `SelectedFormation` association with
tooltip `44957 + i` — except button 6, which is 48152. `OpenFormationWindow` seeds the variable from
`GameGetFormation(0)` and paints it; `SelectFormation` is a two-state paint driven by the module global
`last_formation`, which starts `null` so the first call paints only one button, and whose `!=` guard is
what keeps a re-selected formation from flickering back to un-pressed.

Two more table-only bindings fell out (FA-20): `GameGetFormation` and `GameGetPartyGold` were inline
arrows in the `GemRB` table, so no GUIScript could import them. Both are named exports now and the
facade publishes them, because `UpdateControlStatus` takes no arguments and can only reach the engine
through a binding the HUD installed in `onLoad` — the same shape the shared module's binder uses.

One earlier pin had to move: `r2021`'s "PST has no MessageWindow, so it falls through to bg2's" was
true only while the module was missing. It now asserts the opposite for `MessageWindow` and keeps the
fall-through law with a script PST really does not override (`Console`).

Next: `pst/Game.py`, which is what calls all of this (`import MessageWindow`, then `MessageWindow.OnLoad`),
and which needs the `runGUIScript` `Game` special case to start forwarding arguments for
`CheckKarachUpgrade` (`Actions.cpp:3034–3081` passes three).

## 2026-12-07 · r2025 — PST's `Game.py`: two functions, one dispatch bug

`pst/Game.py` (66 lines) has only two entry points, and the smaller of them hid a live defect.

**`EnterGame` (:12–16)** is three statements: `GameSetPartySize(MAX_PARTY_SIZE)`,
`GameSetProtagonistMode(0)`, then `MessageWindow.OnLoad()`. `MAX_PARTY_SIZE` is not a constant — it is
`GemRB.GetVar("MaxPartySize")` (`GameCheck.py:13`) — so the port reads the facade's `maxPartySize` and
the test proves a configured 4 lands as 4, not as the default 6. The HUD hand-off is pinned through the
side effect it has (window 0 is loaded) rather than by patching a module namespace, which ES modules do
not allow.

**`CheckKarachUpgrade` (:19–66)** is Dak'kon's blade upgrade and the interesting half. Three thresholds
interact:

- the fighter level picks the **suffix** — `""` at 4, `"2"` at 7, `"3"` at 10 — tested most severe
  first so a jump of two levels lands on the higher one, and only when `oldLevel` is _below_ the
  threshold: 10 → 11 crosses nothing, so the function refuses. A `levelDiff` of 0 means "no old value"
  and resets `oldLevel` to 0.
- the morale picks the **prefix** — `"g"` crossing up through 15, `"n"` up through 6 and _down_
  through 15, `"b"` down through 6, and `"b"` again as the fallback when nothing crossed.
- `if not prefix and not suffix: return False` — and since the prefix else-chain always yields
  something, that test is only reachable through the level-4 threshold's empty suffix.

The blade is then `prefix + "karach" + suffix`, created in slot 10 (karach is his default weapon), and a
`Roll(1, 2, 0)` chooses between `dak082` and `dak083`.

**The defect (PC-1 in `found-issues.md`).** `boot.js`'s `runGUIScript` special-cased `Game` as
`fn(guiScriptSvc())` — the facade and nothing more. `Actions.cpp:3034–3081` runs
`RunFunction("Game", "CheckKarachUpgrade", …)` with **three** arguments (globalID, morale delta, level
delta), so the port dropped all of them: `IE_SPECIFIC` never compared equal to 7 and the whole chain was
unreachable in a live PST session. This was written down as a known-broken seam in r2022's entry and is
fixed now, one round before it would have mattered.

The fix is not a one-line `...args`: the rule is worth naming. There are three argument shapes in
`RunFunction` — bound modules (`Container`, `MessageWindow`) bind their own services and take nothing;
`Game` takes the facade **and** its arguments; everything else takes the facade alone (and takes no
facade at all when the caller supplied arguments). That is now one exported
`dispatchGuiScriptFunction(moduleName, fnName, gameType, svc, ...args)`, which `runGUIScript` delegates
to and which the test drives directly — so the law is pinned without booting a game, from both sides:
the three arguments reach `CheckKarachUpgrade` and produce `nkarach3`, and an unbound module with no
arguments still receives the facade in its first parameter.

## 2026-12-07 · r2026 — PST's intro and menu, and the label bug it flushed out of every pack

`pst/Start.py` (71 lines) is the smallest Start in the tree — one START window with three buttons — and
it still found a defect that had been sitting in _three_ other scripts.

**The script.** `OnLoad` plays `BISLOGO`, `TSRLOGO`, `OPENING` unless `SkipIntroVideos` is set, and the
same call sets it, so a second entry never replays them; the three are chained (`playMovie` returns a
promise in hosts that own movie support, and upstream blocks on each). Then START window 0: New Life
(control 0), Resume (2) and Quit (3, also the Escape key), the version label, `Focus()`, and **`Main.mus`**
— PST's own title theme, not the shared `Theme.mus`. `QuitPress` opens START window 3 as a **grey-shadowed
modal** (`ShowModal(MODAL_SHADOW_GRAY)`) with strref 20582 in the text area, Confirm (1, strref 23787) wired
to `GemRB.Quit` as the default press, and Cancel (2, strref 23789) closing the window on Escape.
`NewLifePress` and `ResumeLifePress` both clear `PlayMode` first — upstream's comment says the variable
distinguishes an initial start from an in-game change — then pick `NewLife` (via `LoadGame(None)`) and
`GUILOAD` respectively.

**PC-2, the real find.** `CreateLabel(…, "FONTDLG", …)` passes a fonts.2da **resref**, and the C binding
resolves it itself (`Case IE_GUI_LABEL: new Label(rgn, core->GetFont(ResRefFromPy(font)), …)`,
GUIScript.cpp:2008–2019). The port's `createWindowLabel` handed the argument straight to `new Label(...)`,
so a resref became `label.font` — a string where a Font belongs — and every caller had to pre-resolve.
`addVersionLabel` (a port addition reached from `Start.js`, `Start2.js` and `StartOpt.js`) did
`svc.getFont?.("REALMS") ?? null`, and **no facade publishes `getFont`**, so every version label in every
pack was created font-less and drew nothing. The fix is at the binding's home: `createWindowLabel` resolves
a string through `Interface::GetFont` and logs a miss (rule 12), while still accepting an already-resolved
Font; `addVersionLabel` now passes `"REALMS"` exactly as upstream does. Pinned by
`r2026-pst-start.test.js` on both sides (an unknown resref → font-less label, a Font object → passthrough,
`null` → null, and the version label itself).

**Recorded, not "fixed": `GemRB.Version` is a dead attribute.** `pst/Start.py:33` — and `bg2/Start.py:46,
:82, :148`, `GUIOPT.py:75`, `iwd2/Start.py:56`, `iwd2/Options.py:27`, `demo/Start.py:32` — read
`GemRB.Version`, while the module registers only `GEMRB_VERSION` (`GUIScript.cpp:13204`). Upstream therefore
raises `AttributeError` on that line, which aborts `OnLoad` _before_ `Focus()` and `LoadMusicPL`: no title
music, no focused menu, in every game. The port keeps going with the empty string and logs the miss at
DEBUG. Matching upstream's exception here would mean aborting a GUI script on a typo, which is not a
behaviour worth reproducing; the deviation is one line and cited.

Next: `pst/Maze.py`, then the inventory/record panes (`GUIINV`, `GUIREC`, `GUIMA`, `GUIMG`, `GUIPR`) and
the save/load pair.

## 2026-12-07 · r2027 — PST's modron maze, and the three loops that needed a bound

`pst/Maze.py` (445 lines) plus the shared `maze_defs.py` is PST's biggest non-UI script and its least
Python-ish: it does not draw anything. It fills the engine's 64-entry maze block (Game.h) with a randomly
grown spanning tree and then rewrites each maze area's exits the first time the player walks in. Every call
it makes is a `GemRB.*` binding, and `guiScriptSvc` runs through `installPythonBindings` (GUIScript.js),
which publishes every name from the module table — so this port reads like the Python, with
`svc.SetMazeEntry(...)` and `svc.GetMazeEntry(...)` rather than a bespoke seam per call.

Three laws are worth writing down because a translation gets them wrong quietly:

- **positions are packed `x * MAZE_MAX_DIM + y`**, except in the area names, which go through
  `ConvertPos(pos) = ((pos & 7) << 3) | (pos >> 3)`. That function is an involution, which is why the same
  call converts area names in both directions; the test asserts the involution for all 64 cells rather
  than a few sample points.
- **`ME_WALLS` records the wall on the room's own side**, so growing into `pos + 1` sets _south_ and into
  `pos - 1` sets _north_. The generator's `WALLBITS` table is indexed in the axis order
  (north/east/south/west) while `WALL_SOUTH` is 1 and `WALL_NORTH` is 2 — two different orderings in the
  same file, and both are preserved.
- **`GetPossible` prepends** (`possible[:0] = [newpos]`), so the candidate list comes out in the reverse of
  the check order. That is not cosmetic: the caller picks with `Roll(1, len, -1)`, so a list built with
  `push` would grow a different maze from the same seed.

**MB-1, the round's one deviation.** Upstream has three `while` loops with no termination argument:

- the trap probe walks forward from a random cell and _wraps to 0_ at the end of the table — if every cell
  were taken it would never exit. Bounded at one full sweep (64 probes) with a named log.
- `while not MainRoomFits(...)` re-rolls a random 2×1 slot until one lands; on a crowded grid that is
  unbounded. Bounded at `dims²` rolls, falling back to the last slot with a log.
- the foyer `while x != nordomx and dims-1 != nordomy` has a **conjunct** condition — note the `and`, which
  makes it exit as soon as `x == nordomx`. The port reproduces the condition as written (its oddity
  included) and only adds a sweep bound.

That is the whole deviation surface: nothing else about the maze is "improved". The `easymaze` 2da path,
the 4/6/8 × 5/12/20 difficulty table, the `AR13FD`/`AR13WZ`/`AR13FY`/`AR13EN` special-area links, the
`CLOW`/`CMOD`/`CHIGH` spawn with its `RNDTRE06`/`RNDTRE07` treasure, the `Trap<letter>`/`1300trp<n>` region
and the `ME_VISITED` one-shot guard are all pinned by `r2027-pst-maze.test.js` (14 tests).

Next: the inventory/record panes (`GUIINV`, `GUIREC`, `GUIMA`, `GUIMG`, `GUIPR`), then the save/load pair
and the options/journal panes.

## 2026-12-07 · r2028 — PST's inventory page, and the `SlotMap` remap it needed in `UpdateSlot`

`pst/GUIINV.py` (263 lines) is the first PST pane whose law reaches **out** of its own file: PST does not
draw its sheet from the authored CHU layout at all. `InitInventoryWindow` walks `GetSlotType(-1)["Count"]`
and wires whatever control each `slottypes`-style row names, then `UpdateInventoryWindow` installs the
character's own `avslots.2da` row as `InventoryCommon.SlotMap` (`:147–148`) and calls
`InventoryCommon.UpdateSlot` for the 46 visible slots (`:150–152`). The remap therefore lives in
`InventoryCommon.updateSlot` (`:760–791`), where the doc block had recorded it as the one unported arm
since r1883 — that note is now gone, the arm is ported, and the non-PST path is byte-for-byte what r1883
pinned.

Three display laws come with it: a display slot may show **another real slot's** item
(`GetSlotType(SlotMap[slot]+1)`), an inaccessible `-1` row shows **nothing at all** — not even its own
background, because PST keeps invisible items such as `MORTEP` in those slots (`:764–771`, `:841–845`) —
and when nothing is equipped the first quick-weapon button displays the _default weapon_ (fists), which
must not be draggable (`using_fists`, `:774–778`, `:816–818`). The dropped item still goes to the
quick-weapon slot, which is why only `OnPress` is cleared.

Two wire-level details are preserved rather than tidied:

- **the `ItemButton` var is 0-based here** (`SetVarAssoc("ItemButton", slot)`, `:69`) while every other pack
  binds `slot + 1` and the shared `MouseEnterSlot`/`MouseLeaveSlot` subtract one unconditionally
  (`InventoryCommon.py:219`, `:232`). A PST hover therefore re-runs `UpdateSlot` for `slot - 1`. That is
  upstream's own off-by-one; "fixing" it here would make the port disagree with the game, so it is cited
  and pinned instead (`r2028-pst-guiinv.test.js`).
- **the border colour pair is one mutated dict** upstream (`:74–77`: set border 0, swap `r`/`b`, set
  border 1). C++ `SetBorder` copies the colour per call, so border 0 is blue and border 1 red; the port
  builds two `Color`s because its `setBorder` stores the reference. Same pixels, different mechanism, and
  the test asserts both colours.

Port additions (rule 12 only, no behaviour change): an uninstalled `SlotMap` would raise `TypeError` on
`len(None)` upstream — the port logs and answers `GetSlotType(slot+1)`, the same shape as the
out-of-range arm; a missing or non-numeric `avslots` cell raises upstream (`list(map(int, …))`) — the port
logs the row and installs an empty map, so the page is empty rather than half-drawn; and an empty
`GetActorPortrait` answer clears the portrait after naming the miss, exactly the way `SetPicture("")` does.

The ground pile reuses the shared `bindItemSlotActions` (`InventoryCommon.py:804–813`, `:849–851`) instead
of re-typing the handler set, the same call BG2's page makes — with the difference the port already chose
for BG2: an empty ground button also drops its stale `DRAG_DROP_CRT` handler.

`r2028-pst-guiinv.test.js` (14 tests) pins the registry, the five `UpdateSlot` laws from both sides
(mapped item, out-of-range, `-1` blanking, fists shown, fists not draggable, no map installed), the init
wiring (0-based var, border pair, alignment, NUMBER font, ground styling, scrollbar, portrait drop target,
encumbrance button, the three tooltips, the white info label, TopIndex reset), the update wiring
(`SlotMap` installation from the `SPECIFIC` row, the scrollbar `TopIndex` clamp, the close hook, 46 slots
visited, a malformed cell), the refresh laws (name/short and long, AC, hp pair, gold, class strref,
single-button encumbrance, the ground pile's four states, stack text, unidentified border, the "nothing
here" 4273 tooltip, cleared presses) and PST's own `OnAutoEquip` DUSTROBE hack. `r1883-inventory-slots`
now installs a `SlotMap` for its PST `IVSLOT` case, since that path only exists once a page has been
there.

Next: `GUIREC`, then `GUIMA`/`GUIMG`/`GUIPR`, the save/load pair and the options/journal panes.

## 2026-12-07 · r2029 — PST's load screen, its `Autodetect` body, and the IWD2 background bug they exposed

`pst/LoadScreen.py` (51 lines) is the third load screen in the port and the smallest, but it is a genuine
overlay: **PST has no `loadhint` table at all**. The shared bg2 file and `iwd2/LoadScreen.py` both roll a
hint row and print it into `MsgSys`; PST rolls nothing, prints nothing and jumps straight from the game's
own `STR_LOADMOS` mosaic to the skull animation. Its picture law is the other difference: when the game
string is empty the picture comes from _what is happening_ — twenty `GUILS%02d` for `LS_TYPE_LOADING`, ten
`GUISG%02d` for `LS_TYPE_SAVING`, the single `GUIDS10` for `LS_TYPE_UNLOADING` (`:25–31`) — with the `%02d`
applied to `Roll(1, 20, 0)`/`Roll(1, 10, 0)`, so the ranges are 1..20 and 1..10 and the last frames are
`GUILS20`/`GUISG10`. `SetLoadScreen` is empty here (`:16–17`): unlike IWD2 there is no per-area `areaload`
lookup, the picture is fixed for the whole screen.

The end-of-load half is the closure upstream defines inside `StartLoadScreen` (`:35–42`): the skull at
control 1 goes from `GSKULOFF` (:49) to `GSKULON` (:37), the window is re-read through its `LOADWIN` alias,
its close pauses the game (`GamePause(0, 0)`) and `SetTimer(Close, 500, 0)` closes it half a second later.
The port hoists that closure as `EndLoadScreen(svc)` so the 500 ms law can be pinned exactly
(`setTimerClock` + `updateTimers`: still open at 499 ms, closed at 500).

`pst/Autodetect.py` (21 lines) is the sixth `GameType=auto` module and the simplest: six files — the three
start-up files every game shares plus PST's `VAR.VAR`, `RESDATA.INI` and `BEAST.INI` — for a priority-100
hint. `AUTODETECT_MODULES` now carries `pst`, and it is exported so the registry itself can be asserted
(the previous registry test could only reach the runner's behaviour, not the table).

**LS-1, found in the sibling file.** IWD2's load screen called `loadScreen.setBackground(loadPic)` with the
_resref string_, where upstream's `SetBackground` is the C binding (`GUIScript.cpp:2242–2266`) that resolves
the resref through `SpriteFromPy` first. `View.setBackground` stores whatever it is given, so IWD2's load
screen handed a string to the video driver's sprite blit. The port now goes through `viewSetBackground` —
the same seam GUIOPTExtra already used, for exactly this reason (a colour dict vs a sprite) — and
`r1973-iwd2-loadscreen.test.js` asserts the resolved sprite instead of the string it used to pin. PST's own
page uses the same seam from the start.

`r2029-pst-loadscreen-autodetect.test.js` (9 tests) pins the registry (three distinct load screens), the
three picture families and the `STR_LOADMOS` preference, the `LOAD_PROG` bar with its `Progress` binding and
`EndReached` handler, the unlit skull and the modal shadow, the two logged refusals, the skull/pause/500 ms
close law, and `Autodetect`'s file list, priority and its win in the real `autodetectGameType` walk.

Next: `GUIREC` (1300 lines, the biggest remaining PST file), then `GUIMA`/`GUIMG`/`GUIPR`.

## 2026-12-07 · r2030 — PST's map page, and the world-map slot `GUIMACommon` was reading from the wrong game

`pst/GUIMA.py` (122 lines) is the twelfth PST script and the second whose law spills out of its own
file, but for a different reason than `GUIINV`'s `SlotMap`: **`GUIMACommon.MoveToNewArea` reads the
world-map control from the game's own `GUIMA` module** — upstream's `import GUIMA` resolves through
`sys.path` per GameType, so on a PST install it is `pst/GUIMA.py` that owns `WorldMapControl`. The port
had a static `import { getWorldMapControl } from "./GUIMA.js"` in `GUIMACommon.js`, which meant a travel
click on PST's pane read the BG2 module's global — always `null`, so the click did nothing at all
(`MA-1`). The slot now lives in `GUIMACommon.js` (`setWorldMapControl`/`getWorldMapControl`), both GUIMA
variants install their control there, and the `GUIMA.js → GUIMACommon.js` direction is the only one left,
which also removed a module cycle.

The page itself is PST's own shape. It is GUIMA **window 3** (BG2's is GUIMAP:2), and the note editor is
not a modal: control 4 is the editor, it is handed to the map control as its `LinkedLabel`
(`ReplaceSubview(3, IE_GUI_MAP, Edit)`, :39), and then both it and the name label are **reparented under
the map** (:59–60) so they scroll with it. The Add-Note button is the SET_NOTE switch for the map's
`ShowMapNotes` variable (:30): pressing the map in that mode clears the editor's `IGNORE_EVENTS` and
focuses it (:108–118), and the editor's Done action (`TextEdit.Action.Done`) clears the text, restores the
`MAMOSED1` background, writes the note at `MapControlX/Y` with colour 1 and puts the map back into
VIEW_NOTES (:93–106). The map name comes from `MAPNAME.2D`'s `STRING` column keyed by the current area
(:48–49) — an empty answer is left as an empty label rather than a crash.

The travel pane is GUIWMAP:0 under its own alias `WIN_PSTWMAP` (:74) — the alias `GUIMACommon` looks for
when it closes the pane after a trip — with the world map built from `FONTDLG`/`WMPTY` and **one** brown
colour `{30, 8, 0, 0xff}` passed for the normal, selected and not-visited entries (:76–77). `Travel` binds
INVALID_VALUE on the free-browse call (:78, `GUIScript.cpp:1865–1875`) and the press action only exists
when a destination was given (:82–83).

`r2030-pst-guima.test.js` (8 tests) pins the registry, the map built around the editor with both
reparented children and the `MAPNAME` label, the SET_NOTE handshake from both sides, the travel pane's
alias/colours/`Travel` binding/click action, the MA-1 handshake (PST's control _is_ the one GUIMACommon
answers, and clearing it leaves none), and the note write plus its logged refusal. `gui-guima.test.js`
(41 tests, bg2/IWD) stays green over the moved slot.

Next: `GUIREC` (1300 lines), then `GUIMG`/`GUIPR`/`GUISAVE`/`GUILOAD`.

## 2026-12-07 — PST's load window: a page the shared binder cannot draw (r2031)

`pst/GUILOAD.py` (167 lines) is the thirteenth PST script and the second whose _frame_ is entirely its own
(`GUIINV`'s was its slot map). The shared binder keys off controls 34/25 and its five rows, whereas PST
authors cancel 46, load 14–17, delete 18–21, the area previews 1–4, portraits from 22 (four rows of
`min(6, MAX_PARTY_SIZE)`), scrollbar 13, and the label blocks at `0x10000004+i` (slot name) and
`0x10000008+i` (file date). A second binder was the smaller deviation: the shared file's row handlers read
the row off the button's own value, while PST's carry it in the GUI dictionary variable `LoadIdx`
(`SetVarAssoc("LoadIdx", i)`, `:36`/`:42`) — which is also why the confirmation window carries nothing and
simply re-reads `TopIndex + LoadIdx` (`:130`).

Three upstream details are kept deliberately:

- **The page opens on its last full page** (`TopIndex = len(Games) - 4`, `:61–64`) and binds the
  scrollbar's maximum to _that_ value (`:66`); the delete path re-binds it to `max(0, len - 4)` after
  `del Games[Pos]` (`:135`). The asymmetry is upstream's, and both ends are pinned.
- **`SetVarAssoc` binds a control, it does not write the dictionary.** After a delete the dictionary still
  holds the old `TopIndex` until the bar is actually pressed, so the redraw that follows re-reads the same
  index over the shortened list. Pinned as behaviour rather than "fixed" into a write.
- **Only the slot name and the save file date are printed** (`:89`, `:96`): PST has no game-date label, and
  `GUICommon.SetSaveDir()` (`:59`) is the whole token setup, so no BG1 chapter prefix can reach the label
  even when a `CHAPTER0` token exists.

Port additions (rule 12): every control the pack does not author is logged with its id under
`pst/GUILOAD`, where upstream raises. `TextAreaControl` (`:16`) is initialised to 0 and never assigned
upstream, so the port has no equivalent slot.

Pinned by `r2031-pst-guiload.test.js` (13): the registry; the frame wiring (both `LoadIdx` bindings, the
locked picture-only previews and portraits, the escape cancel, the scrollbar proxy, the last-page seed and
focus); the short-list first page; the draw (enabled/disabled rows, name and file date, preview, portraits,
`None` on an empty row); the date having no chapter prefix; LoadGamePress (close → StartLoadScreen →
LoadGame → EnterGame, and its logged refusal); the delete question (flags, three controls,
MakeDefault/MakeEscape, grey modal); the confirmed delete (save removal, `del Games[Pos]`, the stepped
binding, the real page range, the redraw, close + focus); the emptying delete; cancel; and both
missing-pack refusals.

## 2026-12-07 — PST's mage book, and the shared spellbook page it is not (r2032)

`pst/GUIMG.py` (199 lines) is the fourteenth PST script. The shared `GUIMG.py` is BG2's 837-line
sorcerer/contingency book, so PST's file is not a variant of it but a different page: level arrows on
controls 0/1 with the global left/right hotkeys, the twelve memorized slots on 2–13 (each with a filled
`{0,0,0,160}` border and the `Memorized` dictionary binding), the twenty known-spell buttons on 14–33 (each
carrying its book index in its own value), the long name in label `0x10000027` and the `LEVEL` caption in
`0x10000026` (`:21–109`). The spell-info window is **GUIMG:4** — the shared file's is 3 — with its back
button on 4, the icon on 1, the description on 2 and the book icon's BAM on 5 as `'SPL' +
SpellbookIcon[2:]`; the unmemorize confirmation is **GUIMG:6** with the question on 2 (`:130–189`). There
is no sorcerer book, no sequencer page and no erase button: a memorized slot either unmemorizes at once or,
when it still carries `Flags` (a spent copy), asks through window 6 first.

Two details worth naming:

- **The known-spell walk starts at 0 when the book is empty** (`:103–104`: `i = -1` then
  `range(i + 1, 20)`), so an empty page blanks every button rather than only some. Pinned, because the
  natural JS rewrite (`for i in 0..known` then a trailing loop) would skip nothing and look identical.
- **`UpdateMageWindow`'s window argument defaults to the module global** (`:45–47`) and the level arrows
  call it with no argument at all; the port keeps `updateMageWindow(null, svc)` as the "use the module
  window" call and logs when that window was never opened.

Port additions (rule 12): every control the pack does not author is logged with its id under `pst/GUIMG`;
`BindControlCallbackParams` (GUICommon.py's `lambda: callback(*args)`) becomes a plain closure, which is
what the whole port does at every `OnRightPress` site.

Pinned by `r2032-pst-guimg.test.js` (13): the registry against the shared module; `InitMageWindow` (both
global hotkeys, twelve borders and `Memorized` bindings, the twenty button values); the long-name and
`LEVEL` caption; the memorized draw (icon, `NO_IMAGE` NAND, the unspent vs spent press, the right press,
the tooltip, the border, the empty `IVSLOT` frame, the blanked slot); the known draw and the empty-book
walk; the 0…8 level clamp with the caption following; the info window (window 4, Done, UseColor label,
icon, text area as event proxy, `SPL` icon BAM, grey modal); memorize (and its logged refusal); the
unmemorize confirmation (window 6, three controls, default/escape, the redraw becoming an empty frame) and
the direct unmemorize; both top-window loaders; and the missing-pack refusals.

## 2026-12-07 — PST's priest book: the draw owns the button values (r2033)

`pst/GUIPR.py` (206 lines) is the fifteenth PST script and the priest twin of r2032's mage page, but it is
not a copy with two strings swapped. The shared `GUIPR.py` binds the twelve slots through
`SetVarAssoc("Memorized", i)` and carries a remove window; PST's page is the plain 12-memorized / 20-known
grid with the arrows on 0/1 (global left/right), the name in `0x10000027`, the `LEVEL` caption in
`0x10000026`, the info window GUIPR:4 and the unmemorize confirmation GUIPR:6 (`:20–201`).

What is genuinely different from PST's own mage page, and therefore worth pinning:

- **The page stops at level 5, not 8** (`:126`), and each arrow redraws the _module_ window
  (`UpdatePriestWindow(PriestSpellWindow)`, `:122`/`:130`) rather than passing nothing.
- **The known buttons get their `SetValue(i)` in the draw** (`:106`), not in the init: a button that falls
  out of the known list therefore keeps its previous value, and a button that comes back in gets the fresh
  index. The mage page initialises all twenty up front. Both shapes are upstream; the pin keeps them apart.
- **Every memorized slot re-installs its `{0,0,0,160}` border on each redraw** (`:64–66`), on top of the
  same call in the init (`:31–35`). Harmless upstream, but it means a redraw resets a border that a
  `EnableBorder` left off.
- **The page carries `AdjustWindowVisibility(Window, pc, CantUseSpellbookWindow(pc, True))`** (`:49`) — the
  priest flag reads `DRUIDSPELL` _and_ `CLERICSPELL`, and a class that cannot cast either disables the whole
  window. PST's mage page has that call commented out upstream.
- **The used module global is `PriestSpellWindow`**, while `PriestWindow = None` is declared at `:17` and
  never touched. The port keeps one `priestSpellWindow` slot and says so, instead of "fixing" the name.

Port additions (rule 12): every control the pack does not author is logged with its id under `pst/GUIPR`,
and both window refusals name the window id.

Pinned by `r2033-pst-guipr.test.js` (12): the registry against the shared file; the init (arrows, twelve
borders and `Memorized` bindings, the known buttons left untouched); the visibility gate for a cleric and
for a monk; the memorized draw with the re-installed border, the spent/unspent press split, the empty
`IVSLOT` frame and the right press; the known draw with the values written by the draw and the empty-book
walk; the 0…5 clamp; the info window (window 4, `SPL` icon, event proxy, grey modal); the confirmation
(window 6, default/escape, the removal reaching the book) and the direct unmemorize; both top-window
loaders; and the two refusals.

## 2026-12-07 — PST's save windows: two toggles, a hidden page and an extra row (r2034)

`pst/GUISAVE.py` (296 lines) is the sixteenth PST script and `pst/GUILOAD.py`'s twin with one extra row: the
list opens on `max(0, len(Games) - 4 + 1)` — "one more for the 'new game'" (`:79`) — and the row just past
the last save is the "Empty" slot (strref 28647) that starts a save, savable but not deletable (`:101–106`).
The frame is the load page's (cancel 46, save 14–17 with strref 28645, delete 18–21 with 28640, previews
1–4, portraits `22+i*6+j`, scrollbar 13, labels `0x10000004+i`/`0x10000008+i`) with the row variable named
`SaveIdx`; the previews and portraits are picture-only here — unlike the load page's LOCKED ones (`:66–73`
vs `GUILOAD.py:44–55`).

Four shapes this file owns and the shared `GUISAVE.py` does not, all pinned:

- **Both windows are toggles.** `OpenSaveWindow` with a page up closes it and returns (`:33–41`), which is
  exactly what `CancelPress` is (`:180–182`), and `OpenSaveDetailWindow` closes the dialog it finds
  (`:187–192`) — the detail window's own Cancel button is bound to that call (`:211`).
- **The delete question hides the page instead of shadowing it**: `SaveWindow.SetVisible(False)` then
  `ConfirmWindow.Focus()`, with no `ShowModal` (`:158–178`), and the question is GUISAVE **3**. Upstream
  never shows the page again; its Escape toggle closes it, so the flow is kept verbatim (this is a PST
  quirk, recorded rather than repaired).
- **The confirm/cancel asymmetry of `ConfirmWindow`**: `DeleteGameCancel` clears the global (`:154`),
  `DeleteGameConfirm` deliberately does not (`:137–140`). The port keeps the one slot and the asymmetry.
- **`CloseSaveWindow` re-enters the page to close it** (`:290`) and then either quits to `Start`
  (`QuitAfterSave`, `:291–294`) or hands over to `GUIOPT.OpenOptionsWindow` (`:296`); the load-screen call
  `ConfirmedSaveGame` would make is commented out upstream (`:278`) and stays out.

One seal this round needed: PST's `QuickSavePressed` uses `GemRB.SaveGame`'s _slot_ prototype
(`SaveGame(1, -1, preview)`, `GUIScript.cpp:4304`, `:4358–4365`), while the facade only carried the
`(save, name, preview)` form. The facade now also exposes `saveGameSlot(index, preview)` →
`CreateSaveGameAtIndex(slot, MultipleQuickSaves, preview)`, so the second prototype is reachable —
`pst/GUISAVE.py:286` is its first caller.

Port additions (rule 12): every control the pack does not author is logged with its id under `pst/GUISAVE`;
the empty-name return in `ConfirmedSaveGame` (`:272–273`) and both "window is gone" guards log, where
upstream is silent.

Pinned by `r2034-pst-guisave.test.js` (20): the registry against the shared binder; the preview taken
between two GAMEWIN states; the frame wiring (`SaveIdx` bindings, picture-only previews and portraits, the
event proxy); the `len - 4 + 1` seed with no scrollbar range; the page toggle; the three-way row draw
(save / Empty / blank) with the file date in the list; the detail window (Overwrite vs Save, the game-date
label, the name edit's ValueChange/Done, the captured preview, the portrait flags, the grey modal and the
focus _after_ it); its toggle; the empty-name Save button; `ConfirmedSaveGame` (save call, both toggles, and
the logged empty name); the slot-form quick save; the delete question (hidden page, GUISAVE 3, default and
escape, focus without a modal); the confirmed delete (removal, the dictionary write the load page does not
do, the `len - 4 + 1` range, the redraw, the page left hidden); cancel vs confirm's global; both
`CloseSaveWindow` paths; and the three refusals.

## 2026-12-07 — PST's journal has no chapters: quests and beasts are recomputed (r2035)

`pst/GUIJRNL.py` (361 lines) is the seventeenth PST script and shares almost nothing with the shared
journal: PST has **no chapters, sections or user entries**. Its four windows (menu 0, quests 1, bestiary 2,
log 3) recompute their contents from `quests.ini` / `beasts.ini` every time they open, and the log is a
read-only dump of the last entries.

The quest law (`:156–234`) has two traps that a "tidy" implementation would lose, both pinned:

- **The ending suffix is `chr(ord('A') + e)` for the loop index `e`** (`:185–188`), so the first _suffixed_
  ending is `B`, not `A`: `possibleEndings = 2` reads `completeChecks` (plain) and `completeChecksB`.
- **A block with zero checks counts as satisfied.** `completed`/`assigned` start at 1 and the loop may not
  run, so a quest whose `completeChecks` is absent is _completed_ with the default description "0"
  (`:189–199`), and one that has completion checks but no `assignedChecks` is _assigned_ (`:207–218`). A
  quest is only invisible when a real check fails in both blocks — which is why the two lists are rebuilt,
  never patched.

The bestiary (`:313–325`) filters by `GameIsBeastKnown` and files each beast under its own INI `class` cell
(0 = PC-side, 1 = NPC-side), then sorts both lists; the picture button is not authored in the CHU at all —
`CreateButton(8, 19, 19, 281, 441)` (`:266–267`) — and its `SetPicture` goes through `SpriteFromPy`
(`GUIScript.cpp:3371–3399`), so the port resolves the resref (`svc.getImage`) and logs a miss instead of
handing a string to the button.

The log (`:330–361`) walks `range(size - 250, size)`, i.e. **250 iterations even for a short journal**;
`GetJournalEntry` answers None for the negative indices and the loop skips them, so nothing is printed for
entries that do not exist. The day header is `[color=FFFF00]` + strref 19310 + ` 1 + int((STARTTIME +
GameTime) / 86400)` + `:[/color]`, with `STARTTIME/VALUE` read from the `YEARS` table when the menu page
opens (`:53–55`) — the log page depends on that module global, which is why it never reads the table itself.

Port additions (rule 12): a missing `YEARS` table, an unknown quest condition, a cleared selection in either
list and every unauthored control are logged; upstream raises or prints.

Pinned by `r2035-pst-guijrnl.test.js` (17): the registry; the `YEARS` read and the menu wiring; both
"missing table" and "missing control" refusals; the four conditions plus the unknown one; the suffix-B
ending, the assigned fallback and the both-blocks-fail case; the rebuild-not-append law; the quests page
(filters, Back/Escape/focus, Done, the `SelectedQuest` binding, the event proxy); the `- <title>` list and
its cleared pane; the description select; the bestiary (known-only, class split, sort, the runtime
`CreateButton` frame and flags, `default` → `imageKnown` pictures, the PC/NPC switch); the log (250-frame
walk, the day header, the strref text, the focus) and its empty case; and the two top-window loaders.

## r2036 — PST's character generation and level-up page (`GUIScripts/pst/NewLife.py` → `pst/NewLife.js`)

PST's GUICG 0 is one script for two jobs, and the port keeps that shape: `openLUStatsWindow(svc, type,
levelDiff)` (`NewLife.py:39–152`) builds the page for chargen (`type` 0) or for a level-up (`type` 1), and
every press handler is a named export the CHU's `OnPress`/`OnMouseEnter` can reach, exactly like the Python
module-level functions.

- **The level-up form is TNO's alone** (`:46–51`): `LevelUp` is the `Type` argument, and the page returns
  without loading a window unless `GetPlayerStat(pc, IE_SPECIFIC) == 2` and `LevelDiff != 0`. Chargen instead
  calls `CreatePlayer("charbase", 1)` (`:53`).
- **The pools are the page's own module state**, not the character's: `TotPoints = 21` for chargen after
  seeding every stat to 9 (`:66–69`), `TotPoints = LevelDiff` with `StatLimit = [25]*6` for a level-up
  (`:60–65`), and `StatLowerLimit` is captured from the actor's _base_ stats on the level-up path (`:63`) but
  stays `[9]*6` on chargen (`:28`). The port mirrors that with `getPlayerStat`/`setPlayerStat`'s base flag —
  `base = 1` maps to `actor.getBase`, so a level-up's floor is the unmodified stat.
- **The STR row is a ladder, not a number.** `strPress` walks `extras = (30, 60, 90, 99, 100)`: 18/0 → 18/30,
  18/30 → 18/0, 18/100 → 19 and back, 19 → 18/100, anything else ±1 (`:251–280`); the description then reads
  `strmod[s]` and adds `strmodex[strEx]` when `s == 18 and strEx` (`:282–290`), swaps to-hit and damage when
  to-hit is 0 (the STR 16 row prints one number, `:284–287`), and prints the **19** row when `strEx > 60`
  (`:292–293`) — a description-only substitution, the stat stays 18/xx.
- **AC and HP are previews this page computes itself** (`:167–183`): level-up reads the actor's
  `IE_ARMORCLASS`/`IE_HITPOINTS`; chargen starts at 10/20 and applies `−(DEX − 14)` above 14 and
  `(CON − 9)·2` plus `(CON − 14)` above 14. Accept on chargen writes `hpinit[CON].HP` to `MAXHITPOINTS` and
  `HITPOINTS = x + 100` (`:211–217`) before `FillPlayerInfo(1)`/`EnterGame` (`:219–221`).
- **The 18/xx label and the ladder disagree on purpose**: the label prints `18/` + ("00" when `strEx == 100`)
  (`:157–162`), which is why `18/100` renders as `18/00` while the description row is 19.

Port additions (rule 12): a missing `abcomm`/`hpinit`/`strmod`/`strmodex` table, an unknown string ref and a
non-numeric stat all log; `pyFormat` (`{}`/`{n}`/`{{`/`}}`) stands in for Python's `str.format` on the TLK
description strings (`:294`, `:300`, `:322`) because the C++ engine hands the port a raw `GetString` result.

Pinned by `r2036-pst-newlife.test.js` (14): the registry; chargen's charbase/21/9 frame; the level-up gate
and its pool; the label formatter (18/45, 18/00, DEX/CON previews); Accept's spent-pool question, the
level-up close, the hpinit tail and the `EnterGame` call; Cancel's question and its disabled state; the six
description presses; the ladder in both directions; the strmod/strmodex formatting; and Increase/Decrease's
pool, limit and floor.

## r2037 — PST's right-click wheel (`GUIScripts/pst/FloatMenuWindow.py` → `pst/FloatMenuWindow.js`)

PST is the only Infinity Engine game with `HAS_FLOAT_MENU`, and its wheel is a module of seven modes
driving five slot buttons (`FloatMenuWindow.py:26–55`). The port keeps one exported function per Python
`def` (the GUI script dispatcher names them) plus the module state getters the tests read.

- **Opening pauses the game and hijacks the selection handler** (`:96–115`, `:207–213`): `OnClose`
  restores whatever `SelectionChangeHandler` was installed before, unpauses, and then _uses_ the row that
  was selected — quick item (`:104–105`), quick weapon (`:106–107`) or spell (`:108–111`). There is no
  Confirm press: closing the wheel is the action. The port reads the previous handler from
  `GUICommonWindows.getSelectionChangeHandler` instead of the Python closure capture, which is the same
  slot upstream.
- **The wheel is rebuilt, not reused**: `OpenFloatMenuWindow` calls `LoadWindow(3, "GUIWORLD")` every time
  (`:123`), deletes the redundant 6–10 band (`:179–182`) and re-binds the five slots' `ItemButton` var, font
  and anchor (`:184–191`) before painting. `PST` then pulls `SetButtonAnchor`'s inset to y=1 through
  `GUICommon.py:816`.
- **Weapons mode always ends with Guard in slot 0**: `UpdateFloatMenuItem` paints `10+i`, but `i == 4` calls
  `UpdateFloatMenuGroupAction(0)` (`:352–355`), which repaints _slot 0_ with `ACT_DEFEND`. So a quick-weapon
  wheel shows the four slots plus Guard and the identified item at index 0 is overwritten — upstream
  behaviour, pinned by the test rather than "fixed".
- **The two icon painters reset each other**: items use `SetSprites('AMGENS'|'AMHILITE', 0, 0, 1, 0, 0)`
  plus `SetItemIcon(..., 6)` (`:346–361`), spells clear `NO_IMAGE` and OR in `PICTURE` (`:396–402`).
  Both are ported literally.
- **Spells are paged through the encoded index**: `Spellbook.GetUsableMemorizedSpells` stores
  `SpellIndex + 1000 * (1 << BookType)` (`Spellbook.py:57`), `SetVarAssoc("Spell", …)` publishes it
  (`:417`) and `SpellPressed` decodes `Type = Spell // 1000`, `Spell % 1000`
  (`ActionsWindow.py:1142–1144`). The port's `decodeSpellIndex` is that decode, and `ActionsWindow.js`
  gained `pressSpell(pc, type, index)` because its SpellPressed replacement is a closure over the bound bar.
- **`UseSpell` double-shifts the book mask** (`:60` after `:325`): `spelltype` already holds `1 << book`,
  and `SpellCast(pc, 1 << spelltype, slot)` shifts again. Kept and cited (rule 1) — it is what the C++
  binding would receive too.
- **The spell-book gates read the class row, not the actor**: `CLERICSPELL == "*"` picks the mage book
  (`:317–321`, `:87–90`) and a missing `BOOKTYPE` makes the spell press a no-op (`:500–502`).

New canonical helpers this round (rule 4 — one home each): `Spellbook.getUsableMemorizedSpells`
(`Spellbook.py:32–73`), `GUICommon.usingTouchInput` (`:741–742`) and `GUICommon.setButtonAnchor`
(`:813–817`, now also used by `InventoryCommon.js`). `GUICommon.openFloatMenuWindow`'s PST arm calls the
facade's `openFloatMenuWindow` hook, which boot binds to the module — the previous "not ported yet"
refusal is gone (the r1638 pin was re-pinned to the hook).

Deviations (rule 12): the records press logs a refusal because PST's `GUIREC` is not ported yet; every
unauthored GUIWORLD control is logged instead of raising; `GUICommon.SetButtonAnchor`'s PST branch is
selected from the facade's `gameType`, the same check `GameCheck.IsPST` makes.

Pinned by `r2037-pst-floatmenu.test.js` (18): the constants; the no-PC refusal; the pause/target-mode/load
frame, tooltips, hotkeys and ignored handles; the deleted 6–10 band; the anchored NUMBER slots; SINGLE vs
GROUP mode selection; the five page buttons; the records refusal; the group actions (including close-then-act);
the weapons painter with Guard; `SelectItem`'s toggle and touch close; `refreshSpellList`'s book choice; the
spell row (icon, memo text, encoded `Spell` var, decode); the three `Use*` helpers; the OnClose use; the
pager wrap; the portrait pagers; and the mode switches with the touch dialog close.

## r2038 — PST's options pages (`GUIScripts/pst/GUIOPT.py` → `pst/GUIOPT.js`)

Eight pages and two packs in one upstream file (`:8–17`), all built on `GUIOPTControls`. The port keeps
one exported function per Python `def`; the two module-level `CreateTopWinLoader` values (`:85–86`) become
`toggleOptionsWindow`/`openOptionsWindow`, because the Python constants are closures over the `GemRB` global
the facade replaces.

- **The main page pauses once and force-saves** (`:34–35`): `GamePause(1, 1)` then `SaveConfig`, and it
  closes an open container window first (`:37`). Its Load Game label is whitespace-normalised —
  `" ".join(GetString(2592).split())` (`:52–54`) — to squeeze the German double space.
- **The GemRB-options button is laid out from the Audio button's frame** (`:80–81`):
  `AddGemRBOptionsButton(Window, frame, 115, 80, "OSSAVE")`, which is why the port asserts the created
  `Button` lands at `(frame.x + 115, frame.y + 80)`.
- **Audio Cancel restores a snapshot**: the seven volume/processing variables are read into a module
  dictionary when the page opens (`:145–146`) and written back only when the `Cancel` var is 1 (`:135–137`),
  then the ambients are refreshed (`:138`). `Done` keeps the new values — both are pinned.
- **The gamma sliders act as they move** (`:118–121`): brightness is the raw value / 5 (the 0–40 range
  `GemRB.SetGamma` validates, `GUIScript.cpp:10930–10950`) and contrast / 20 (0–5), so the port clamps to
  those and calls the facade's `SetGamma`.
- **The feedback page is a pair of shifted variables**: `Circle Feedback` is set from
  `GUI Feedback Level - 1` on open (`:219`) and written back as `+1` from its OnChange (`:243`); the five
  checkboxes are bits 1/2/8/32/64 of `Effect Text Level`, in PST's own order (`:234–238`).
- **The autopause page is seven bits of one variable** (`:258–264`) — "checkboxes OR the values if they
  associate to the same variable".
- **The key map is data, not a window**: a literal `key_list` of `(label, key)` pairs with `None` marking a
  section header (`:339–356`), 60 rows per page, headers painting the name cell cyan and leaving the key
  cell blank, actions binding both cells to `KeyAction` (`:399–416`). `OnActionLabelPress` (`:420–436`) is
  ported but deliberately unbound — upstream's two `OnPress` lines are comments (`:410`, `:415`).
- **The movie list is the `MOVIDESC` table**: options are column 0 of every row (`:464`), `SelectedMovie`
  starts at 0, and Play resolves the row _name_ (`:473`) — the movie resref — before `PlayMovie(key, 1)`.

New helpers in the shared `GUIOPTControls.js` (rule 4 — the canonical home upstream is
`GUIOPTControls.py`): `optHelpText` (`:133–141`, aliases `OPTHELP` and keeps the strref as the control's
value so mouse-leave handlers can restore it), `optBuddyLabel` (`:143–164`, PST paints the buddy with
`GPERBU10` and sets its text because only drawn pixels take events) and `hasMouseOver` (`:170–171`).

Deviations (rule 12): a missing `MOVIDESC` table is a logged refusal on both the open and the play paths
(upstream would raise on `GetRowCount`); `TrySavingConfiguration` logs a failed `SaveConfig` where upstream
`print`s; the quiet path when the page has no help textarea is logged by the shared helper.

Pinned by `r2038-pst-guiopt.test.js` (15): the key-list constants; the save-config log; the main page's
pause/save/buttons/squished label/version/extra button; the Quit and Load presses opening their windows; the
video page's help alias, Done/Cancel with PST's `Cancel` binding, modal and focus; the gamma mapping; the
audio snapshot and Cancel/Done; `UpdateVolume`'s two groups; the gameplay page's live tooltip delay and mouse
speed plus the PST page-button help; the feedback slider mapping; the autopause bits; the load/quit strrefs,
Save's `GC` gate, `QuitAfterSave` and `Start`; the key map's cells and bindings; and the movie list.

## 2026-12-07 — r2039: PST's record sheet, slice 1 (`pst/GUIREC`), and two seams it defined

`GUIREC.py` is the largest remaining PST script (1300 lines), so it lands in two slices; slice 1 is
`GUIREC.js:1–599` — the four window globals and the level-up module state (`:43–55`), `InitRecordsWindow`
(`:59–108`) and `UpdateRecordsWindow` (`:116–243`) with its nine help hotspots, the handlers
(`:249–364`), `GetCharacterHeader` (`:366–422`), PST's own `GetNextLevelExp` (`:425–435`) and
`GetStatOverview` (`:438–598`). The module is **deliberately not registered** in the
`GAME_SCRIPT_MODULES.pst` overlay yet: `OpenInformationWindow` and `OpenLevelUpWindow` are named rule-12
refusals, so a records press still reaches r2037's logged refusal in `FloatMenuWindow` rather than opening a
half-bound window. Slice 2 (the information/biography windows and the whole level-up chain, `:600–1300`)
registers it and deletes both stubs plus that FloatMenu refusal.

Four upstream laws the round pins rather than tidies:

- **TNO's header is per class** (`:373–390`): the Nameless One reads the level/XP _pair of his current
  class_ (`LEVEL`/`XP`, `LEVEL2`/`XP_MAGE`, or `LEVEL3`/`XP_THIEF`) and has no second class; everyone else
  is single-classed or a multiclass pair whose XP is **halved** (`:396`) and whose second row is
  `Classes.GetRowName(3)` unless `HasMultiClassBits` says 3 — the "fighter/mage" id — in which case row 0.
- **`GetNextLevelExp` is PST's own** (`:425–435`): below 20 it is `xplevel[Class, Level+1]`, at 20 and past
  it extrapolates `LVL21PLS[Class].XPGAP · (level − 19)` on top of the level-20 cell. The shared
  `LUCommon` helper stops at the last NextLevel column and answers 0, so this is not a duplicate but a
  different law — it stays local to the file.
- **The record rows are `GUIRECCommon.TypeSetStats` data, not layout**: `'s'` rows carry a _stat id_ (the
  formatter reads base and modified from the actor), `'d'` rows are already-resolved strings, and an
  all-zero block emits the PST "none" strref 41275 rather than a blank.
- **`18/xx`** is `%02d` of `STREXTRA % 100` (`:163–166`) and every label reddens when the modified stat
  differs from the base, white otherwise (`:171–173`).

Two port additions, both marked at the call site and recorded as **GR-1** in `found-issues.md`:

1. The state row's `states.NAME_REF` is read with `GTV_REF` upstream (`:469`) and pushed into a `'d'` row,
   so GemRB would print the bare strref digits; the port resolves it through `GetString` first.
2. The faction/alignment help cells are likewise `GTV_REF`s that upstream concatenates into a `str + int`
   (`:254`, `:267`) — a Python `TypeError`; `helpText` resolves them.

Seams reused, not invented: `getValidSkill` (`GUIRECCommon.py:486–500`) needs `clskills` and the class/kit
row, so `GetStatOverview` threads `tables.ClassSkills` into it; `TextArea.Append` is the port's
`appendText`, and `.format(bon1, bon2)` is `pst/NewLife.js`'s `pyFormat` — the same `{}`/`{0}`/`{1}`
semantics, reused instead of re-implemented.

Pinned by `r2039-pst-guirec.test.js` (20): the init wiring and the nine hotspots; the `abcomm` refusal; the
level-up gate; name and STATS portrait; AC/HP/HP-max with their strref tooltips; the six stats with
`18/51`, red vs white; the race row's three arms plus the plain `SPECIES − 1`; sex/class; the alignment
frame `(3·18//16 + 18%16) − 4 = 1` and its help; the faction frame and help; the overview ↔ hotspot
switching; the strength row's formatted bonuses and the plain `-1` form; the other five hotspots' columns;
TNO's header; a multiclass pair's halved XP and lowercased rows; `GetNextLevelExp` below and past 20; the
overview's class block, AC/"p", resistance/"%", APR `1½`, THAC0 `'s'`, no backstab for a fighter and no
free-slot row; TNO's free slots and the cleric's `4239` bonus row; the two rule-12 refusals; and the state
getters/reset.

## 2026-12-07 — r2040: PST's information and biography pages, and the facade's missing `GetPCStats`

`pst/GUIREC.js` slice 2 ports `GUIREC.py:600–740`, the two pages the record sheet's buttons open:

- **`OpenInformationWindow`** (`:600–707`) — GUIREC:5. Its four distinct laws: the two party shares are
  Python's floor division of the PC's kill totals over the party's (`:661`, `:667`), so 300 of 1000 XP is
  `30%` and a party with no kills answers `0%` rather than dividing; the strongest-kill row answers the
  PST "none" strref **41275** only for the sentinel `BestKilledName == -1` (`:644–646`); the time row is
  the pair `SetCurrentDateTokens(stat, True)` (tokens only) + strref **41277** (`:648–650`), which is why
  the label must be resolved _through_ `GetString` for `<GAMEDAYS>`/`<HOUR>` to appear; and the eight
  value labels are repainted white on every open (`:677–700`) — upstream sets them unconditionally, so a
  label the pack did not author is a logged refusal here instead of a silent skip.
- **`OpenBiographyWindow`** (`:708–740`) — GUIREC:12, the `bios.2da` `BIO` cell of the PC's `SPECIFIC`
  row cast through `int()`. Missing table, missing row and missing window are three separately named
  logs (upstream raises on the first two).
- **The toggle pair** (`:604–611`, `:712–718`): a second press on either page closes it, but the
  information page closes a biography _on top of it_ first, and closing the biography re-shows the
  information page's grey modal shadow. Both are pinned as state transitions, not just as text.

**FA-21 (fixed here).** The facade had no `GetPCStats`: `GUIScript.cpp:5721–5772` is ported in
`GUIScript.js`, but no facade object exposed it, so a GUI script written against the facade could not
read the performance dict at all (PST's page would have been a silent no-op, and IWD2's would have kept
its "no PCStats" refusal). The facade now carries `getPCStats`, and the binding accepts **either** a
party slot (what upstream's Python holds) **or** the actor handle the port's scripts carry — the same
actor/integer convention the rest of the port uses. Pinned by `r1720-python-bindings-gui.test.js`.

**FA-22 (recorded, not fixed).** While checking whether IWD2 already used that dict I found the whole
`iwd2/` GUI-script family calling a facade shape that does not exist anywhere in the engine: 67 sites in
`iwd2/GUIREC.js` alone use `svc.GetVar`/`svc.GetString`/`svc.GetPCStats`, i.e. Python's capitalised
binding names, while every facade in `boot.js` is lowercase camel and defines no capitalised key. Those
pages therefore throw under a live IWD2 boot and only pass because each unit test's fake `svc` authors
the capitalised names. Fixing it is the IWD2 milestone's own round (plan §10): it needs a per-call-site
audit plus a live-boot pin, not a blind rename inside a PST round.

Pinned by `r2040-pst-guirec-info.test.js` (11): the GUIREC:5 load and its two buttons; the name, class,
kill, time (with the real `GAMEDAYS`/`HOUR` tokens from a 3-day 2-hour clock) and favourites; the
`-1`/`41275` sentinel row; the two party shares and the zero-total case; the eight white labels; the
Done toggle; the biography's `bios.2da` row, its Done toggle and its modal; and the six logged refusals
(no stats, no GUIREC:5, no GUIREC:12, no `bios` table, no `bios` row, closing a biography with no
information page under it). `r2039-pst-guirec.test.js` keeps 19 (its combined refusal test became the
Level-Up-only one) and `r1720` gains the actor-handle assertion.

## 2026-12-07 — r2041: PST's level-up arithmetic (GUIREC slice 3a) and upstream's proficiency quirk

`pst/GUIREC.js` slice 3a ports everything `OpenLevelUpWindow` computes before it paints, so the window
round can stay about wiring: `GetNewTNOSaves` (`GUIREC.py:1184–1217`), `IsNewMaxTNOLevel` (`:1220–1224`),
`GetSingleClassHP` (`:1226–1251`), `GetConHPBonus` (`:1253–1269`), `GetThac0` (`:1271–1279`),
`GainedWeapProfs` (`:1281–1297`) and `RedrawSkills` (`:881–888`).

Four laws worth naming, each pinned rather than tidied:

- **TNO's saves are a best-of-three.** `GetNewTNOSaves` reads `SAVEWAR`, `SAVEWIZ` _and_ `SAVEROG` at each
  class's own level (the levelling class at the level being reached) and keeps the lowest value per row;
  a class at level 21 or past it is skipped because the tables end there. So the answer is the
  per-row minimum across all three, not the levelling class's table.
- **New ground, not raw levels.** `IsNewMaxTNOLevel` compares the level being reached with
  `max(Level - LevelDiff)` — TNO's previous best in _any_ class — and `GetSingleClassHP`/
  `GetConHPBonus` use it twice: repeats pay a flat 1 HP and no CON bonus, and only the genuinely new
  levels roll `hpclass` → the per-class table (`SIDES`/`ROLLS`/`MODIFIER` through `core->Roll`, with the
  _row_ clamped at 20 while the level keeps climbing).
- **`Level`/`LevelDiff` are arrays.** Upstream's `LUCommon.GetNextLevels` answers one entry per class and
  the helpers index them positionally, so the module state (and `getLevelUpState`) now carries arrays;
  r2039's pin was re-pinned to that shape.
- **`RedrawSkills` treats an unset `SkillPointsLeft` as locked.** `GetVar` answers `None` for a missing
  key and `None == 0` is false upstream, so "no variable" must not unlock Done. The port compares
  `=== 0` rather than `?? 0` for exactly that reason.

**GR-2 (recorded as `disproven`, mirrored).** `GainedWeapProfs`' first arm tests
`avatar_header['PrimClass'] != "FIGHTER"`, but `GetCharacterHeader` lowercases `PrimClass` before storing
it (`:420–421`), so the arm is always true for TNO: GemRB never grants him proficiency points, neither
from `charprof` nor from the after-level-20 one-per-three-levels rate. That is upstream's behaviour, and
parity is the law, so the port mirrors it with a comment naming the quirk and a pin that would fail if
someone "fixed" it locally. A real fix has to change GemRB first.

Pinned by `r2041-pst-guirec-level-helpers.test.js` (14): the three-table save minimum and the level-21
skip; TNO's new-ground maths both ways; the HP roll, its level-20 clamp and the flat repeat; the CON
columns and the paired halves; THAC0's clamp; `charprof`'s level-row/name-column shape; TNO's
zero-points arm; the after-20 rate; and `RedrawSkills` with 0, a positive pool and an unset variable,
plus each helper's logged refusal when its table is missing.

## 2026-12-07 — r2042: PST's level-up accept and specialisations (GUIREC slice 3b, part 1)

`AcceptLevelUp` (`GUIREC.py:741–783`) and `HandleSpecializationBonuses` (`:785–879`) are the half of the
PST level-up chain that writes the actor; the window that calls them (`OpenLevelUpWindow`, `:890–1183`)
is the next round. Both are ported as written upstream, with the module state the window will read.

- **The class level goes where `LEVEL_STATS` says.** Upstream picks the stat with
  `LEVEL_STATS[switcher_class]` and falls back to `IE_LEVEL` when the class has no row
  (`:753–762`) — the switcher being the class the _chosen_ proficiency belongs to, resolved through
  `namelessOneClass` and the `clastext` row name. The port reproduces that two-step lookup instead of
  guessing a stat from the class id, so a kit or a dual-class shape lands where GemRB lands.
- **Both HP pools are written, and the repeat is flat.** `hp` and `hp2` take
  `GetSingleClassHP(... )` — the same helper that already pays a flat 1 HP on a repeat level — so the
  AC/HP in the record sheet and the level-up preview can never disagree.
- **Specialisation is a matrix of strings, not of numbers.** `HandleSpecializationBonuses` looks the class
  up in `GLOBAL("Specialist")` (1–9), bumps the matching stat or grants the class's first bonus, then
  floats `FloatMessage(<globalID>, strref + 1000000)`. The port keeps the `+1000000` and the `GLOBAL`
  read verbatim; the messages live in `SPECIALIST_MESSAGES` keyed by the stat they describe.
- **`setGlobal` is a host facade, because upstream's `GLOBAL` is a script-runtime write.** GemRB reaches
  it through `GameScript::SetVar`, which resolves the sender's `LOCALS`/`MYAREA` scope; the port's
  scripts carry the same actor/area handles, so the binding delegates to
  `script.runtime.variables.setVariable` with the scope the sender implies, and logs (rule 12) when the
  runtime or the sender is absent instead of dropping the write silently.

Pinned by `r2042-pst-guirec-accept.test.js` (14): the five save writes and the two HP pools; the
proficiency pool against `FREESLOTS` and the overflow into the chosen weapon; the `LEVEL_STATS` and
`IE_LEVEL` arms; `skills.save()` + `saveNewSpells` + the window close and the skill-window hand-off with
its characteristic points; the `GLOBAL("Specialist")` 1–9 lookups and their float messages; and the
logged refusals when the class table, the level row or the runtime is missing.

## 2026-12-07 — r2043: PST's level-up page closes the chain (`pst/GUIREC` complete)

`OpenLevelUpWindow` (`GUIREC.py:890–1183`) is the last piece of PST's record sheet: GUIREC:4 with
Accept, the avatar/class/AC labels, the five saving throws, both HP pools and the overview text. With
it the module is registered in the `GAME_SCRIPT_MODULES.pst` overlay and
`pst/FloatMenuWindow.js`'s records press opens the page (its old named refusal is gone).

- **Two `LUCommon` helpers were missing and are now ported.** `GetNextLevels` (`LUCommon.py:27–59`)
  is the only place that knows TNO draws from three separate XP stats (`IE_XP`/`IE_XP_MAGE`/
  `IE_XP_THIEF`) while every other character divides its XP by the class _count_; `GetLevelDiff`
  (`:61–78`) applies `max(0, Level - current)` with the dual-swap's stat order. The PST page is their
  first caller, but the law is generic — the helpers live in `GUIScripts/LUCommon.js`, not in the
  game's file.
- **Upstream's level-count loop needs a progress bound.** `while avatar_header['XP'] >=
GetNextLevelExp(NextLevel, Class)` (`:999–1001`, `:1049–1052`, `:1076–1079`) terminates only
  because the PST `GetNextLevelExp` (`:425–436`) extrapolates past level 20 with `LVL21PLS`'s XPGAP.
  A class row whose XPGAP is 0 makes the Python loop spin forever, so the port requires the threshold
  to _rise_ at every step and otherwise stops with a logged warning (rule 21). The bound is the
  helper's own arithmetic, not an invented iteration cap.
- **`LevelUp.getNewSpells` takes the port's `(old, new)` pair.** Upstream reads
  `Level`/`LevelDiff` out of its module globals; the port's helper takes `{name, level, newLevel}`
  objects, so the page builds them from `getNextLevels`/`getLevelDiff` at the call site — the same
  arithmetic upstream performs on `Level1 = Level - LevelDiff` (`:988–990`).
- **`LUSkillsSelection.setupSkillsWindow` keeps its port signature.** Upstream's last two arguments
  are `classid, scroll`; the port injects `services` in that position (its `classid`/`scroll` live in
  an options object), so the PST call passes `{classid: 0, scroll: false}` — the same `0, False`.
- **GR-2 shows end-to-end here.** A TNO never gains proficiency points (`GainedWeapProfs` compares
  the lowercased `PrimClass` with "FIGHTER"), so the overview's generic proficiency line never
  appears for him; the page is pinned to that, not worked around.

Pinned by `r2043-pst-guirec-levelupwindow.test.js` (11): `GetNextLevels`/`GetLevelDiff` for a single
class, a multiclass pair and TNO's three pools; the avatar/class/AC labels and the Accept strref; the
save labels (a save never gets worse), both HP pools and the class die that rolled them; the overview
lines (HP, CON, THAC0 written on open, the specialist text, GR-2's missing proficiency line); the
multiclass arm's halved HP and both save tables; the two logged refusals; the flat-XPGAP bound; the
Accept wiring and Done gate; and the state the accept press reads. r2039's refusal pin became the
"no GUIREC:4" refusal it now is, and r2037's records-press title follows the wiring.

## 2026-12-07 — r2044: `TextContainer.cpp` read, and why the port's GUI cites were stale

§8's per-file loop reached the largest remaining seam file. The census flagged five of its 58 rows;
all five are faithful, and the read's real product was the cite sweep around them.

- **The flags were questions, and the answers were "no gap".** `ImageSpan::DrawContentsInRegions`
  scores OVERLOAD because the port's one body serves both upstream overloads; `RemoveContent`'s two
  rows are the 1-arg/2-arg pair the port spells `removeContent`/`removeContentInternal`;
  `DeleteContentsInRect` scores SHALLOW because the port carries a logged no-layout guard upstream
  asserts against (`:618`), which _adds_ branches while removing none; `AppendText` is the same
  overload-pair story and `TextContainer::DrawContents` scores _above_ upstream for the same reason.
- **The port's GUI cites had drifted because it was written against an older oracle.** The GUI files
  were ported before the `_blobs_/gemrb-master` checkout reached its current revision, so a doc block
  naming a function carried the span that function had _then_. `TextContainer.cpp` gained lines
  steadily (its `RemoveContent` was `378–382`, it is `396–399` now; `DrawContents` was `702–729`, it
  is `734–760`), so a single offset cannot repair them — each range has to be re-derived from the
  function the doc block names. This round did that for the 26 mismatches the census's span pairing
  reported, including the inline cites inside the bodies (`:392` → `:410`, `:600` → `:629`,
  `:609` → `:640`, `:636` → `:664`, `:725–727` → `:756–757`, `:728` → `:759`) and the two duplicated
  doc blocks the drift had left behind (`SizeChanged`, `FindContentForChar`, `setMargin`).
  `port-depth --cite-outside` now reports 0 for the file, down from 7.
- **The checker cannot see everything, so the read still matters.** Two doc blocks legitimately cite
  two spans at once (`TextSpan`'s ctors `:24–27`/`:29–32`, `DidFocus`/`DidUnFocus` `:816–826`) and
  stay as they are: the census pairs each with one overload, so its mismatch report will keep
  listing them. That is the documented limit of the instrument, not a defect to paper over.
- **A wrong claim, not a wrong cite (GUI-7).** The `LayoutInFrameAtPoint` guard was commented
  "upstream asserts a font (TextContainer.cpp:46)". Upstream asserts no font at all — it takes the
  holder `LayoutFont()` answers and asserts the _sizes_ it computes (`:60, :64, :71, :75`); line 46 is
  inside `LayoutFont`. The guard itself is a legitimate rule-12 seam addition (missing metrics must
  be reported, not dereferenced), so only the comment changed.

One side effect worth stating: the doubled doc blocks were also _double-counted_ by
`verify-status` as mechanical ports, so its population moves 971 → 970 with this round. That is a
corrected double-count, not lost coverage — the single surviving marker still names the same pin.

Pinned by `r2044-textcontainer-gui-rows.test.js` (12): the first-region-only image blit with the draw
offset; `RemoveContent`'s removal/parent-clear/layout-drop, its `doLayout` switch (false skips the
relayout, the 1-arg overload always asks from the removed slot) and the foreign-span `null`;
`DeleteContentsInRect`'s intersection loop with the RESIZE_HEIGHT reset plus its logged no-layout
path; `AppendText`'s empty-string no-op, alignment/colour inheritance and `TextLen` accumulation;
`DrawContents`' caret gating (editable + focused + inside), the sprite's own `Frame.y`, the `printPos`
advance and the logged missing-sprite refusal; and the two `SetMargin` overloads.

## 2026-12-07 — r2045: `TextArea.cpp` read — the selection index, and 17 more drifted cites

§8's per-file loop reached `core/GUI/TextArea.cpp` (48 rows, one flag).

- **The flag is compression, not a gap.** `SpanSelector::OnMouseUp` (`:187–202`) walks
  `subViews.rbegin()` to turn the clicked span into an option index; the port replaces the walk with
  `spans.indexOf(span)`. Those agree _because_ upstream resolves the same index through an equally
  reversed `TextAtIndex` (`:160–169`): the two reversals cancel, so the observable law is "a press
  selects the span under the pointer". The port keeps every index forward (the same law, one
  invariant fewer) and the new pin includes the last-span case, which is exactly where a one-sided
  "fix" toward upstream's iterator would start selecting the wrong option.
- **Seventeen more drifted cites, same cause (GUI-5).** The port was written against an older
  revision of the file, so doc blocks carried the spans of that revision: `SizeChanged` `78–95` →
  `78–100`, `UpdateScrollview` `311–348` → `311–358`, `AppendText` `446–515` → `446–510`,
  `UpdateState` `539–570` → `541–570`, `SetSelectOptions` `687–714` → `680–715`, `ClearText`
  `729–750` → `729–751` and the rest of the set, plus the inline pair inside `SetSpeakerPicture`
  (`253–257` → `254–258`) and `ClearSelectOptions` (`637–650` → `639–650`). Two cites deliberately
  cover two upstream functions at once (`GetMargins / SetMargins` `267–277`,
  `DidFocus / DidUnFocus` `582–587 + 589–594`) and now say so.
- **What the checker will keep reporting, and why that is fine.** `--cite-outside` still lists five
  hits, all class-level doc blocks the census attributes to a constructor row while they legitimately
  cite a _different_ function (`:102–115` KeyEvent+OnKeyPress, `:245–265` DrawSelf+SetSpeakerPicture,
  `:326` the `DIALOGUE_SCROLLS` check inside `UpdateScrollview`). Those are the documented limit of
  the instrument (r2044 recorded the same class for `TextSpan`'s ctors), not drift.

Pinned by `r2045-textarea-gui-rows.test.js` (13): the option spans in option order and the numbered
`"N. - "` prefix; press-to-select with the reported index and the last-span case; a press over no
span keeping the selection; the digit keyboard law and its refusals; the recolour of old/new spans
and the already-selected no-op; hover/leave restoring the plain _or_ selected colour; `textAtIndex`'s
bounds; the plain append; and a fresh `TextArea` having no options installed.

## 2026-12-07 — r2046: `Window.cpp` read — two folds confirmed, 15 cites re-derived

`core/GUI/Window.cpp` (47 rows) carried the seam set's last two census flags, and both are
compressions the port documents rather than gaps:

- **`TrySetFocus` (`:293–314`) is `setFocused` + `#changeFocus`.** Upstream's three exits are the port's
  three guards in the same order (same target; the target `CanLockFocus()` false; the current focus
  `CanUnlockFocus()` false), and the happy path calls the old view's `DidUnFocus` before the new one's
  `DidFocus`. The one shape difference is that upstream assigns `focusView = newFocus` on _every_ path
  — with `newFocus` still the old focus when a guard trips, so it is a no-op there; the port returns
  early instead, which is the same state.
- **`RegisterHotKeyCallback` (`:629–644`) scores SHALLOW on a dead branch.** Upstream looks the key up
  and erases it before `HotKeys[key] = std::move(cb)`; a `std::map` assignment replaces the value
  anyway, so the erase only costs a lookup. The port's `hotKeys.set(key, callback)` is the same law,
  and the guard that matters — `key < ' '` refused (`:631–633`) — is preserved.
- **15 drifted cites, the GUI-5 class again.** The port was written against an older revision, so its
  doc blocks named spans that have since moved (`Close` `27–46` → `31–52`, `DidDraw` `191–213` →
  `181–210`, `DispatchEvent` `489–611` → `485–616`, `SetPosition` `262–280` → `262–282`,
  `UseScaleBuffer` `718–736` → `718–735`, `OnMouseDrag` `658–669` → `656–666`, …). The two blocks
  that cite a _pair_ of upstream functions now say both spans
  (`FocusLost / FocusGained` `54–59 + 61–66`, `SubviewAdded / SubviewRemoved` `80–91 + 93–119`,
  `RegisterHotKeyCallback / UnRegisterHotKeyCallback` `629–644 + 646–654`). Doc-block mismatches for
  the file: 15 → 0.
- **What stays reported.** `--cite-outside` still lists 16 hits, all deliberate cross-references: the
  `DispatchEvent` doc names the sub-laws it dispatches to (`DispatchMouseMotion`'s `:350–384`,
  `:373–376`, `:379–381`, the key/touch arms at `:395–419`) and `onMouseLeave` cites the shared
  drag-radius test (`:372`, `:379–381`). Same instrument limit as r2044/r2045, recorded rather than
  "fixed" by deleting honest cross-references.

Pinned by `r2046-window-gui-rows.test.js` (9): the no-op focus set; the cannot-lock and cannot-unlock
guards each leaving the seat untouched and calling nothing; the happy path's old-then-new order;
`setFocused(null)`; the hotkey `' '` boundary both ways; a second registration replacing the first in
one map slot; `dispatchKey` reaching the window hotkey first; and `unRegisterHotKeyCallback` removing
only the callback that matches.

## 2026-12-07 — `IWDOpcodes`: spans re-derived from the census, the skill factory written out (r2047)

Plan §10 item 3 had no coverage left (r1963b settled that) and one measurable debt: the depth census read
`SHALLOW=1 UNCITED=63` for the plugin. Reading those 63 rows showed they were all **documentation**, never
behaviour, and the round settled them the same way r2044–r2046 settled `TextContainer`/`TextArea`/`Window`:
the census already parses the oracle into `name → span`, so the doc spans were **re-derived from the map**
rather than re-typed by hand (83 rewritten ranges, 15 new per-handler doc lines). The map is the authority
here because it is a parse of the same `_blobs_` checkout the cites name; a hand edit is exactly how the
drift got in (`fx_chill_touch` cited `:480–487`, really `:485–492`; `fx_umberhulk_gaze` `:907–950`, really
`:920–972`).

Three choices worth recording:

- **The `skillHandler` factory is gone.** Eight IWD2 skill modifiers shared one factory whose comment cited
  `IWDOpcodes.cpp:1149–1247`; upstream writes eight separate five-line `STAT_MOD` handlers at
  `:1943–2006`, and the shared cite was wrong for all of them. Rule 11 (stay close to the sources) and the
  census instrument agree here: a factory that hides eight opcode identities behind one comment is a
  compression the depth tool is right to distrust. They are eight explicit functions in upstream order,
  behaviour unchanged, all eight `NewStat` calls already pinned by `batch58-iwdopcodes.test.js` (whose own
  title carried the same stale range and was corrected).
- **Two `--cite-outside` hits were kept, not silenced.** `fx_barbarian_rage`'s body cites `:2903` for
  `static const ResRef FatigueRef` and `fx_shroud_of_flame2`'s cites `:1463` for `resref_sof1`/`resref_sof2`
  (`:1460–1464`) — both are file-scope statics declared _above_ their handler, so the cite is correct and
  outside the function span by construction. The doc blocks now say so. The instrument's report-only nature
  is the point: an honest cross-reference is not drift, and rewriting it to point inside the body would make
  the cite worse.
- **The last SHALLOW flag stays as a recorded false flag, threshold untouched.** `ChillTouchPanic`
  (`:496–515`) is a one-line-per-branch compression: `if (Parameter2) state = … else state = …` becomes one
  ternary, and the `TimingMode`/`HasFeature` arms are both there — the JS body scores **more** branch points
  than upstream (4 vs 3) and trips only the `LOC < 40 %` rule (5 vs 15 lines, because upstream spreads each
  statement on its own line). Per plan §14 a flag is cleared by a read plus a pin, never by loosening the
  ratio; the read is in [found-issues](../found-issues.md) with the numbers, and r2045 already pinned this
  opcode's two arms.

Result: `node scripts/port-depth.mjs plugins/IWDOpcodes/IWDOpcodes.cpp` → `113 rows  bound=112/113
SHALLOW=1 UNCITED=0` (the unbound row is the `EffectDesc` table's `nullptr` terminator, not a handler), and
`--cite-outside` reports the two statics above. Verified with `batch58-iwdopcodes`, `r1456`, `r1514`
(registry: every `fx_` handler is still registered) and `r1590` — 53 tests, all green.

## 2026-12-07 — `View::SetFrame` split back into upstream's two steps (r2048)

`core/GUI/View.cpp` had been read twice (r1931's flagged rows, r1935's UNCITED sweep) and both times the
port's one-method `setFrame` was accepted as an equivalent fold of upstream's `SetFrame` →
`SetFrameOrigin` → `SetFrameSize` chain. Re-reading it for this round's census pass showed the fold was
equivalent only for frames that actually changed:

- **Upstream returns early, twice** (`View.cpp:612`, `:623`). A `setFrame` with the same origin and the same
  size therefore never reaches `MarkDirty`. The fold had no early returns and dirtied the view, so a no-op
  move requested a repaint of an unchanged view. That is invisible in a screenshot and cheap in a frame, but
  it is a different invalidation law, and the dirty flag is what `NeedsDraw()` (and therefore the whole
  `Draw` path and the VIEWS debug overlay's red/green) reads.
- **`OriginChanged` was dropped.** It is a virtual no-op with **no overrides anywhere in GemRB**
  (`View.h:116`) — grep of `core/` + `plugins/` finds exactly the declaration and the one call — so nothing
  was drawn wrong, but the hook belongs to the shape of `SetFrameOrigin` and is now there (a marked no-op
  with the cite) so the method reads like upstream's.
- **The size comparison is raw, the clamp comes after** (`:623` vs `:626–627`). The fold compared the
  clamped size against the stored one, which quietly fixed an upstream quirk: a permanently-negative
  request never converges upstream — every call compares `-5` with the clamped `0`, runs the body and fires
  `SizeChanged`. The port now keeps the quirk, and the pin asserts it, because "upstream looks wrong here"
  is not a porting reason (rule 13) and a later reader should see the behaviour on purpose.

The dirty law that survives is upstream's: an origin change dirties from `SetFrameOrigin` (`:616`) and a
size change dirties from `ResizeSubviews`' trailing `MarkDirty` (`:601`) — the same trailing call r1935 had
to add. `setFrameSize` is a real body again (the census's STUB flag on it is gone), so the round's only new
test file, `r2048-view-setframe.test.js` (9), pins the two-step order, both early returns, the raw-vs-clamped
comparison, both `ResizeSubviews` arms (a single side moves, both sides stretch), both `MarkDirty`
overloads, the redundancy of `ContainsView`'s direct-child test, and that `setFrameSize` alone resizes.

## 2026-12-07 — `Interface.cpp` read to the last key, and the census learns about shims (r2049)

`core/Interface.cpp` was the largest flagged file left in the engine (12 flags, 10 of 166 rows). The read
found nine of the ten are the port's structure, not gaps, which is worth writing down because the same three
shapes will keep appearing in later censuses:

- **A law split into named functions.** `InitAudio` (six `initAudio*` steps plus the tail), `LoadGemRBINI`
  (`loadGemRBFeatures` + `loadGemRBINIScalars` + boot's resref/tooltip/palette consumers), `ReadGameTimeTable`
  (`TimeStruct.readGameTimeTable`), `SanitizeItem` (`Inventory.sanitizeItem`) and `Roll` (`RNG.roll`) all
  score SHALLOW or FEATURE-DROP on the row the census pairs with the thin entry point, while the bodies that
  carry the branches and the feature checks sit one call away, with their own cites. Before treating such a
  row as a gap, grep for the callee.
- **An overload pair.** `GetString` (`:1376–1379` is the `HCStrings` form) and `ReadItem` (`:3221–3227` is
  the allocating wrapper) are both one-line compositions upstream; the port keeps the real overload and
  composes the other at its call sites. Nothing is missing.
- **A delegation wrapper.** `Roll`, `SanitizeItem` and the two `GetMessage*` getters forward; the interface
  exports keep upstream's names (rule 2's faithful-mirror goal) while the law lives in its canonical module.

The one thing that was missing: **IF-1**. gemrb.ini's `[resources] WindowTitle` (`:1545–1555`) is the only
key of `LoadGemRBINI` the port never reads, because its consumer is `config.GameName` → `CreateDisplay`
(`:457–465`) and the port's display-creation seam is test-only today (the host builds its own canvas).
Reading the key without a consumer would be inert, and porting the title before the mechanism that shows it
is exactly the ordering rule 13 forbids, so the row is recorded as `open` with the condition that closes it.

The round also fixed the instrument, because the read exposed a lie in it (**LB-4**): `followForwarder`
measures a one-line shim's _callee_ (right — the shim is not the body), but the cite that names the upstream
function lives in the shim's doc block, so every faithful delegation scored UNCITED. The row builder now
credits the shim's doc block when it covers the row's span (the same `citeCoversSpan` test the rest of the
census uses), bounded by the existing `FORWARD_LIMIT`. Engine-wide UNCITED went 9 → 7 with no other flag
moving, and `scripts/port-depth.test.js` pins both directions — a covering cite counts, a cite naming a
different span does not.

## 2026-12-07 — the opcode census asks the helpers, and PST's spans are re-derived (r2050)

`plugins/FXOpcodes/FXOpcodes.cpp` was the next-largest flagged file (8 flags over 334 rows, 48.3 % depth) and
every flag turned out to be about _where_ the census looks, not about missing opcode behaviour: two factory
rows whose law lives in the `pre` function they are handed (`chrPre`/`strPre`), one handler whose
`RULES_3ED` arm is a named helper (`diseaseSlowArm`), one whose `IWD_MAP_DIMENSIONS` choice is a boot seam
(`panicFlee`), and four compressions that are faithful bodies (one statement per upstream line, or a shared
prelude pulled into `eyeOfFortitude`).

Two of those were the instrument's fault and are fixed (**LB-5**), in the same spirit as r1954's fix on the
regular path:

- **The opcode path never filled `helperText`.** `censusOpcodes` went straight from `jsFunctionMetrics` to
  `flagsFor`, so any feature check the handler moved into a named helper counted as FEATURE-DROP. It now
  runs `helperBodiesFor` for function, factory and inline rows alike.
- **A factory row's arguments are part of its body.** `makeMainStatModifier(IE_CHR, chrPre)` keeps the PST
  de-dup and the IWD 18/00 clamp in `chrPre`/`strPre`; `parseHandlerExpr` now returns the call's `args`, and
  `factoryArgBodies` reads the bodies of the identifiers among them (unknown names such as `IE_CHR` are
  skipped, the same rule `helperBodiesFor` follows; bounded at 8 bodies).

Engine-wide FEATURE-DROP went **8 → 5** with no flag increasing anywhere, and the one remaining opcode
FEATURE-DROP (`State:Panic`) is the boot seam, which the census cannot follow by design — a service seam is
listed as such rather than taught to the scanner.

The same pass swept `plugins/PSTOpcodes/PSTOpcodes.js`: its 19 handler doc spans were written against an older
oracle revision (`fx_prayer` `:573–600` → `:1073–1105`, …), which had put three faithful bodies in UNCITED.
Re-derived from the census map, the plugin is now **clean** (0 flags, `--cite-outside` 0), so all three
opcode plugins read clean except FXOpcodes' recorded artefacts.

## 2026-12-07 — the census sweep closes: 66 flags, 66 verdicts (r2052)

Nine rounds after it started (r2044–r2052), the flag-by-flag sweep of `port-depth`'s output is finished: all
**66** engine-wide flags have been read, and not one of them was missing behaviour. The distribution is worth
recording because it says what the instrument is _for_: 60 are the port's own structure — a law split into
named functions, a limbed body extracted into `#`-private helpers, an overload pair, a one-line delegation to
a canonical module — and four are the instrument's own blind spots, each now fixed where it could be fixed
(**D-1** class-aware pairing, **LB-2** `static` formatters, **LB-4** forwarded-shim cites, **LB-5** opcode
helper and factory-argument bodies). Two more are deviations that already had their records (`AC-1`'s
`GameType` gate, `TTFFontManager`'s one-call face seam, `VFS`'s mmap surface). What the sweep actually found
in code is one open item (`IF-1`, blocked on display creation moving into the engine) and one doc defect:
`TextArea`'s joint `DidFocus / DidUnFocus` block wrote its second range as a bare `+ 589–594`, which the cite
parser cannot read, so a faithful one-liner read as UNCITED. Both ranges now carry the file name.

That is the intended way for the census to end: it is a **reading order**, not a task list (§14's first risk
is a padded body passing the ratio; the reverse — a faithful body failing it — is why every flag needs a
human read before it counts). With the list read out, later rounds take their work from somewhere with
authority to name it: a failing pin, a `pending` ledger row, an oracle gap found while porting a new file, or
one of the milestone items (IWD2/PST live checks, both short of real data).

The sweep also leaves the instrument better than it found it: two false-positive families (shim cites,
opcode helper text) and one false-negative family (factory arguments) are closed, each with a pin in
`scripts/port-depth.test.js`, and `port-depth --check` still reports 0 drifted / 0 unresolved over the ledger.

## 2026-12-07 · r2053 — display creation moves into the engine (IF-1: `WindowTitle` becomes the window title)

The census sweep's last open row was not a missing read but a missing **caller**. Upstream
never leaves the window title to the host: `LoadGemRBINI` fills `config.GameName` from
`[resources] WindowTitle` while the default still stands (`Interface.cpp:1545–1553`, the read
defaulting to `GEMRB_STRING`), and the constructor hands that string to
`VideoDriver->CreateDisplay(Size(config.Width, config.Height), config.Bpp,
vars.Get("Full Screen", 0), config.GameName.c_str(), config.CapFPS == 0)` (`:451`, `:457–465`),
whose failure is `ThrowException("Cannot initialize shaders.")` (`:465–467`). The SDL driver
makes the argument the window title (`SDL20Video.cpp:140`). The port had the whole ported
mechanism — `Video.createDisplay` (`core/Video/Video.js:248–262` ← `Video.cpp:39–52`),
unit-tested — and no production caller: each host built its own canvas at construction with
`""`. So the read was inert and the row stayed open.

Rule 13's order (port the mechanism → make it the visible path → delete the stand-in) applied:

- `InterfaceConfig.js` gains `GEMRB_STRING` (`InterfaceConfig.h:20`; the port keeps the bare
  name and lets a host append its own version, where upstream's define bakes in the version);
  `CoreSettings.GameName` uses it.
- `loadGemRBFeatures(ini, config)` fills `config.GameName` (`Interface.cpp:1545–1553`),
  keeping upstream's missing-key (`"GemRB running GemRB"`) and empty-value
  (`"GemRB running unknown game"`) branches, and never overwriting a name the host set.
- `boot.js` calls the display seam right after `initVideo` (`Interface.cpp:457–465`) with all
  five upstream arguments and throws on `GEM_ERROR`.
- The adapters apply the title: `createDriverDisplay(title)` in `platform-web`'s canvas and
  pixi drivers routes it through `SetWindowTitle` (`Video.h:121`, i.e. `SDL_SetWindowTitle` /
  `Emscripten_SetWindowTitle`). An empty title — the surface a host builds at construction,
  before boot knows the game — leaves the page title alone.

**Deviation, recorded at the call site:** the display size is the driver's own `screenSize`,
not `Size(config.Width, config.Height)`. This host's canvas _is_ the window, and boot receives
a partial config from `apps/game` (the same reason `engineScreenSize` exists, r1699); a driver
that is told a size its surface does not have would clip against the wrong rectangle. Every
other argument — bpp, the "Full Screen" var, `CapFPS == 0` → vsync — is upstream's.

`loadGemRBINI`'s two-way bg2ee/bg2 table selection is untouched: IWD2's and PST's own
`WindowTitle` values arrive with those games' rounds.

Pin: `packages/engine/test/r2053-interface-display-title.test.js` — the four `GameName`
branches, the boot-level call (`"GemRB running Baldur's Gate 2"` on the keyless bg2 harness,
`"GemRB running Baldur's Gate 2 EE"` under `gameType: "bg2ee"`, so the title follows the
game's own table per rule 15), and the `Cannot initialize shaders.` refusal. **IF-1 closed**;
the row is archived.

## 2026-12-07 · r2054 — `LoadGemRBINI` reads the running game's own setup

`LoadGemRBINI` never names a table: it asks the resource manager for the `gemrb` resref
(`Interface.cpp:1499`) and the mounted `unhardcoded/<GameType>` set answers (`:388–402`). The
port has carried the same sets as data since r1961 (iwd2) and r2020 (pst), but `boot.js`'
`loadGemRBINI` still chose between bg2ee and bg2 with a ternary, so an IWD2 or PST boot parsed
BG2's `[resources]` — and that section is the function's entire input: every `GFFlags` feature,
`FistStat`, `StepTime`, `MaxFXOpcode`, the cursor/font resrefs and the palettes. Both games'
branches (`3EdRules`, `PSTStateFlags`, and everything gated on them) could therefore never be
taken by their own boots, which is precisely what rule 15 forbids in the other direction.

`GEMRB_INI_BY_TYPE` now maps `bg2`, `bg2ee`, `iwd2` and `pst` to their vendored sets, and a
type with no set (the unsequenced packs of §12: `bg1`, `how`, `iwd`) keeps bg2's setup with a
logged warning — the old silent fallback made visible (rule 12). Nothing about BG2:EE changes:
its table was already the one read, and the pin keeps a bg2ee case beside the two new ones.

Pin: `packages/engine/test/r2054-gemrb-ini-per-gametype.test.js` — the titles
("GemRB running Icewind Dale 2" / "… Planescape: Torment" / "… Baldur's Gate 2" / "… Baldur's
Gate 2 EE", which proves _which_ ini answered), `RULES_3ED` on iwd2 only, `PST_STATE_FLAGS` on
pst only, `HAS_EE_EFFECTS` on bg2ee only, and the fallback warning. Recorded as **GFF-1**.

## 2026-12-07 · r2055 — text decoding: one law (`Interface::TLKEncoding`) instead of two guesses

`Interface::LoadEncoding` (`Interface.cpp:1606–1629`) exists to fill one struct, and the port had it
— but two other rules were doing its job, and both were BG2:EE-shaped:

- boot froze `const gameEncoding = gameType === "bg2ee" ? "utf-8" : "windows-1252"` and handed that
  string to the CRE/GAM/TLK seams, so **bgee/iwdee/pstee** text decoded as windows-1252;
- the TLK cache chose the charset by the _path_ it found `dialog.tlk` at (root → windows-1252,
  `lang/xx_YY/` → UTF-8), which matches BG2:EE by accident and nothing else.

Both now ask one exported function, `textEncodingLabelFor(gameType, config.Encoding)`, which is
LoadEncoding's law spelled out in one place: an EE game type is UTF-8 by suffix (`:1608–1612`);
otherwise the `config.Encoding` table from the vendored `unhardcoded/shared` set — the same INI
upstream opens through the mount, `chinese/japanese/korean.ini` — decides; otherwise the
`EncodingStruct` default ISO-8859-1 (`StringConversion.h:13–18`). The TLK cache takes it as a
`textEncoding` option (a standalone cache, e.g. a preview, still defaults to the classic charset),
and every importer seam reads it at use time rather than at boot's line 2552.

Two defects fell out of following the law through:

- **`EUCKR` had no decoder label.** `korean.ini` says `TLKEncoding = EUCKR` — an iconv name, not a
  WHATWG label, and `Tlk.getStringSync` built `new TextDecoder("EUCKR")` directly, so the first
  Korean string threw `ERR_ENCODING_NOT_SUPPORTED` (seen at boot as a `RangeError` inside
  `probeEndingNewline`). `StringConversion` now owns the mapping (`EUCKR → euc-kr`; GBK/BIG5/SJIS/
  UTF-8/ISO-8859-1 are already labels) and the TLK importer decodes through that one home.
- **An unreadable charset was silent.** The old catch returned `""` at DEBUG, so a mislabelled
  encoding looked exactly like an empty talk table; it is an ERROR now (rule 12) that still reads.

Pin: `packages/engine/test/r2055-text-encoding-law.test.js` — the label per game type and per
`Encoding` table, the three charset decodes, a BG2:EE boot over a UTF-8 `dialog.tlk`, a classic boot
over the same text in windows-1252, and a `korean` boot decoding EUCKR bytes (which is the pin that
would have caught the RangeError). The test helper `buildTlk` gained an `encode` hook so a fixture
can carry any charset. Recorded as **GFF-2**; plan §15 item 6 now lists the read-out era's three
"law with two homes" rounds.

## 2026-12-07 · r2056 — `GameCheck` is the one home for the game-family questions

`GUIScripts/GameCheck.js` ports every function of `GameCheck.py` with its citation, and boot was
answering six of the same questions itself: `isAnyEE: gameType === "bg2ee"` in the `finishChargen`
options, in `prepareLevelUp`, in `levelUp` and in the GUIScripts façade's `isEE`; `isBG1:
gameType === "bg1"` beside three of them; the chargen BIO strref behind `bg2 || bg2ee`; and one
`gameType === "iwd2"` special case.

The module's answer is not the shortcut's: `IsAnyEE()` is
`IsBG2EE() or IsBGEE() or IsPSTEE()` (`GameCheck.py:51–52`) — bgee and pstee included, IWD:EE
deliberately not. So the four `isAnyEE` sites read `false` for every EE install that is not
BG2:EE, and the same held for `IsBG2OrEE` (:39–40) and `IsIWD2` (:27–28).

Every site now reads `guiGameFamilyFlags()`, the object boot already built from the ported module
over one bounded resource probe — so there is one evaluation, one probe cache and one law. The
explicit-bg2 autodetect gate (`bg2/Autodetect.py:18–29`) asks `isBG2({ gameType })` directly
because it runs before GameData exists and needs nothing but the type. The name collision between
the ported `bg2/Autodetect.js` probe (`isBg2Demo()`, the `BG2Demo` flag) and `GameCheck.IsBG2Demo`
(the `GemRB.BG2Demo` attribute) is upstream's and is now commented at the call site.

Deliberately **not** changed: `auxOptions.combined`, still `gameType === "bg2ee"`
(`boot.js:5409`). Upstream's `CTlkOverride` has no `combined` flag — it is a port-only option on
`TlkOverride` — so the faithful condition needs a real read of `TlkOverride.cpp`'s
`LocateString`/`GetAuxTlk` path; a feature test (`ALL_STRINGS_TAGGED`) would also switch IWD2,
which is a behaviour change that must not ride in on a dispatch cleanup. Recorded in
`found-issues.md` (GFF-3) as the next instance of the same family.

Pin: `packages/engine/test/r2056-gamecheck-single-home.test.js` — `IsAnyEE`/`IsBG2OrEE`/`IsBG1OrEE`/
`IsIWD2` over all eleven game types (including the IWD:EE quirk), the façade's `isEE` per booted
type, and the family object the façade carries.

## 2026-12-07 · r2057 — "combined" aux talk tables are the port's EE save reading, not a game type

The last literal family test in boot was `auxOptions.combined = gameType === "bg2ee"`. Reading the
oracle to settle it changed what the flag is:

`CTlkOverride` knows exactly one layout: the `default.toh`/`default.tot` pair
(`TlkOverride.cpp:23–31, 287–330`), with `ResolveAuxString` locating a strref in the TOH records
(`:251–284`), and `TLKImporter::GetString` consulting it **only** for reserved refs — the empty
ref, `>= OVERRIDE_START`, and the `BIO_START..BIO_END` window (`TLKImporter.cpp:359–372`). There is
no combined table anywhere in the tree. So `TlkOverride.js`'s combined branch (`COMBINED_ENTRY_SIZE`,
a `TLK V2`-style version) is the port's reading of how an **EE save** stores its strings — a real
format difference, but a port-side adaptation, which is exactly the kind of deviation rule 11 wants
stated at the seam rather than hidden behind `gameType === …`.

The EE save layout is a property of the game's feature set, and the same function had already
decided it that way two lines below (`gamOptions.enhancedEdition = hf(GFFlags.HAS_EE_EFFECTS)`).
One `const enhancedEdition = hf(GFFlags.HAS_EE_EFFECTS)` now feeds both: the aux format and the
GAM/SAV writer cannot disagree, and a game whose ini sets `HasEEEffects` gets the EE layout
regardless of its type name (which is what bgee/pstee will need).

`boot.js` now holds **no** `gameType === "…"` comparison at all; a scan test keeps it that way so
the family cannot grow a third home again (recorded as **GFF-4**). The mechanism pins stay where
they were: `tlk-override.test.js` (combined and TOH/TOT formats) and `gam-write.test.js`
(`hasEEEffects`).

## 2026-12-07 · r2058 — the census re-measure, and the three citations it still called missing

Six rounds of parity work (r2053–r2057) all touched code the census watches, so this round started by
re-measuring the whole engine instead of trusting the last statement: `port-depth --all --seams`
reported **44 files / 65 flags / 3 UNCITED**. The three UNCITED rows were all documentation, and all
of one shape — a faithful body whose doc block does not name its span:

- `Window.focusGained` and `Window.unRegisterHotKeyCallback` were documented only by a _joint_ block
  sitting above the first body of their pair (`FocusLost / FocusGained (…54–59 + 61–66)`,
  `RegisterHotKeyCallback / UnRegisterHotKeyCallback (…629–644 + 646–654)`);
- `ContentContainer.setMargin`'s second overload range was written `/ :288–291` after the file cite,
  which the cite parser cannot read — the same defect r2052 fixed in `TextArea`.

Each is now a doc block of its own with the full `File.cpp:NNNN`. No body changed: the three laws were
already faithful and already pinned (`gui-control-window.test.js:128,358–366`,
`gui-console-window.test.js:129`, `gui-controls.test.js:138`, `gui-draw.test.js:275`), which is why the
rows were documentation and not missing ports. The census now reads **62 flags, UNCITED 0**.

The round's real product is the generalization: [`lessons-learned.md`](../lessons-learned.md) gains a
refresh entry after the six-round streak, with the two families worth a pre-flight check — **a law
with two homes** (the r2053–r2057 class, with the `rg 'gameType\s*==='` recipe and the ported-module
answer) and **the joint doc block** (one block per body, full file name per span, re-measure UNCITED
after any annotation pass).

## 2026-12-07 · r2059 — the classic data gate, run at last: one regression, three stale pins, one leaky fixture

`npm run test:data` (classic BG2 demo, `GRB_TEST_DATA=1`) had not been run during this streak — rule 8
wants it before a final commit, and it did its job: **3 failures against 8169 passes** on the first run
(two stale pins), then **2 against 8171** once they were re-pinned, and **8173 / 0** when the round closed —
none of those failures visible in the EE-default suite.

**One was a real regression from r2055.** `Interface::TLKEncoding` now gives a classic install
`ISO-8859-1` (`StringConversion.h:13–18`), but `recodedStringFromString` special-cased only the literal
label `"windows-1252"`, so `TlkOverride`'s writer took the mod-256 latin-1 projection while the reader
decoded through `TextDecoder` — whose canonical name for `ISO-8859-1`/`latin1` _is_ `windows-1252`. A
biography's `œ` came back as `S` and its `—` as `\x14`. The fix is not a second table but a single law:
`canonicalDecoderLabel(label)` wraps `new TextDecoder(label).encoding`, and the cp1252 branch asks it. An
unknown label keeps its spelling and falls through to the existing logged projection — one refusal line
per encoding, not two (that is why the new helper does not log: the caller already does, and GemRB's own
`RecodedStringFromWideStringBytes` logs once per failure, `StringConversion.cpp:94–124`). Pinned in
`r2055-text-encoding-law.test.js`; the `GRB_DEBUG_ENCODING` probe line added while chasing it is gone.

**Two pins had stopped describing the port** — `bam-font.test.js` still asserted the pre-unification
`fnt.glyphs.size` (`loadBamFont` returns a `Font` with an `Atlas` now) and `boot-scripts.test.js`
asserted that a Thieving self-click does not spend the mode, which the oracle contradicts
(`GameControl.cpp:2353–2355` has no self-checker, `:2585` calls `ResetTargetMode()` before the switch
queues `PickPockets([-1])`). Both re-pinned to the law; neither engine body changed.

**The guard's own fixture was load-sensitive.** `scripts/mem-guard.test.js` built its 320 MiB on a 10 ms
`setInterval`; with four workers and two suites the timers stretched past the test's 30 s wall-clock bound,
so the run reported `143` (the helper's SIGTERM) instead of the guard's `137`. The fixture now allocates in
one tick — the breach is visible on the next 250 ms snapshot on any machine, and the test runs in 308 ms
instead of 30 s. That is a pin made honest, not a ceiling moved: rule 22's 4 GB stands untouched.

Verified: `npm test` 7962 passed / 211 skipped, `npm run test:data` **8173 passed / 0 failed**, `npm run
check`, `npm run build:web`, `npm run port:report`. The classic gate stays green from here on; it is the
only suite that exercises the demo's latin-1 text end to end.

## 2026-12-07 · r2060 — `UseAsLibrary` is a `bool`: one shape for a flag with five homes

The census had four `FEATURE-DROP` rows left, and the first (`Interface::SanitizeItem`) turned out to
be an **instrument artefact**: the law is fully ported in `core/Inventory.js:143–187`, but
`core/Interface.js:2762` holds a bare-call wrapper and `port-depth`'s `followForwarder` only follows a
`return name(...)` body, so the census measured the wrapper (`loc: 1`) and read every feature branch as
missing. Recorded as **UAL-1** (`open`) — fixing it means resolving an import alias across scanned files,
which moves the census baseline, so it gets its own round.

Following the row's seam instead found a real defect of the family this streak keeps meeting: **one flag,
two shapes, five homes**. `core->config.UseAsLibrary` is a `bool` member upstream (`Interface.cpp:404,
456, 547, 561, 634, 1532, 3118, 3246, 3262, 3409`; `IWDOpcodes.cpp:1074`; `FXOpcodes.cpp:5319–5341,
5901–5911`). The port shipped it as:

- a **function** on `fxServices` (`() => Boolean(config.UseAsLibrary)`), which `FXOpcodes/handlers.js`
  then tested as a value — a function object is truthy, so `Protection:Spell2` could never `FX_ABORT`
  a same-resref re-apply (`FXOpcodes.cpp:5901–5911`) and `State:HoldNoIcon` returned `FX_APPLIED` for a
  non-matching IDS without holding (`:5319–5341`). Both are live BG2:EE behaviour, not tool-mode-only;
- **nothing** on `actorServices`, `mapServices` and the game-data services, so `SanitizeCharges`'
  library-mode early return (`Interface.cpp:3262`), `readItem`'s IWD gold roll (`:3246`),
  `GameData::ResolveRandomItem` (`:3409`), `Map`'s animation-sort and `initActors` skips
  (`Map.cpp:1718–1728`) and AREImporter's library branches were all dead — the injected `false` default
  won everywhere;
- a `bool` `false` default in each consumer's own `svc()` literal, plus one **fallback second home** at
  `TileMap.js:237` (`?? services.config?.UseAsLibrary`) that hid the drift.

The fix is the shape that matches upstream: the seam carries the `bool`, boot computes
`Boolean(config.UseAsLibrary)` once per bag (`fxServices`, `actorServices`, `mapServices`,
`createGameDataServices`), `IWDOpcodes.js:567` reads it instead of calling it, the `TileMap` fallback is
deleted, and a scan pin refuses a `useAsLibrary(` call form anywhere under `packages/engine/src` — the
same guard idea the r2056/r2057 family got. Pins in `r2060-use-as-library.test.js`: both handlers in
both modes, the boot bags (tiny boot for `fxServices` + game data; a real demo boot for the actor bag,
`Inventory.svc()` and `map.services`), and `AvatarRemoval` (`IWDOpcodes.cpp:1074`).

Lesson for the pre-flight list (added to `lessons-learned.md`): a flag that a dozen call sites test as a
value must reach them **as that value from one place**. A seam key that is a function on one bag and
absent on three is worse than a missing key, because the truthy object makes some readers think the
feature is always on while the rest think it is always off.

Verified: `npm test` 7968 passed / 0 failed / 211 skipped; `npm run test:data` **8179 passed / 0 failed**;
`npm run check`, `npm run build:web`, `npm run port:report`; `port-depth --all --seams` unchanged
(62 flags, UNCITED 0, UAL-1 the only known artefact).

## 2026-12-07 · r2061 — the opcode surface, measured instead of claimed

The ledger's `opcodes-iwd2` pending note has said since r1514 that registration parity is closed and
that only behavioural depth remains (it needs a live IWD2 run). Nothing pinned that on a **real
install**, and the failure it guards is silent: `EffectQueue::ApplyEffect` looks a handler up by the
name `effects.ids` gives the opcode, so a body that was ported — and even pinned — but never wrapped
into an `EffectDesc` resolves to "no handler" and the effect simply does nothing. r1650 W10-OPC-5 was
one instance (`PSTOpcodes` exported, never registered).

This round turned the claim into `test/r2061-opcode-surface.test.js`:

- **counts**: FXOpcodes 375, IWDOpcodes 113, PSTOpcodes 25 — exactly the live `EffectDesc` rows of
  `effectnames[]` in each oracle plugin (`IWDOpcodes.cpp:260`'s `PreventAISlowDown` stays out because
  upstream comments it out), and no name is claimed by two plugins (513 distinct descriptors feeding
  the one registry, as `Globals::Init` does);
- **no orphan bodies**: every `function fx_*(` in the IWD/PST modules is referenced by a `wrap(...)`
  (105 and 22 today) — the scan form is the guard for the r1650 class;
- **the real install**: booting `_blobs_/Baldur's Gate II Enhanced Edition` and walking its
  `effects.ids` gives **354 symbols, 0 unresolved**, and `State:Panic` answers a real descriptor — the
  first time the whole BG2:EE surface is proven to resolve, not sampled.

No production code changed, so the pins are the whole product; that is the point of a read-out round.
Recorded as OPS-1..3 (`verified clean`) in `found-issues.md`. The pending item stays: what it names as
remaining is behavioural depth inside registered handlers, which this round neither claims nor touches.

Verified: `npm test` **7971 passed / 0 failed / 211 skipped**; `npm run test:data` **8182 passed / 0
failed**; `npm run check`, `npm run build:web`, `npm run port:report` (port-depth `--check`: 0 drifted,
0 unresolved).

## 2026-12-07 · r2062 — every seam an effect handler reads must exist: three did not

r2060 closed a seam _shape_ bug; the obvious next question was whether every seam the effect handlers
read is supplied at all. It was not a rhetorical question. Parsing every `ctx.<name>` of
`FXOpcodes/handlers.js`, `IWDOpcodes.js` and `PSTOpcodes.js` against what `boot.js` puts on the effect
context turned up **three** dead laws, each hidden by the `ctx.x?.()` optional call (lessons-learned
r1708, rule 12):

- **`playMovie`** — `fx_play_movie` (opcode 0x98, `FXOpcodes.cpp:4983`) played nothing in any game. The
  boot supplied `playMovie` to the GUIScript façade (`guiScriptSvc.playMovie`) and to `Game`
  (`game.services.playMovie`) but never to `fxctx`, and `fxPlayMovie` is the only caller that needs it.
- **`setMoveViewPort`** — PST's `MoveView` (`PSTOpcodes.cpp:1108–1116`) never scrolled the viewport: the
  mover lived on the `GameControl` services (`timer.setMoveViewPort`), not on the effect context.
- **`getStringBlock`** — the `IsVariable` branch of `fx_display_string` (`FXOpcodes.cpp:4525–4536`, the
  "you hear a voice" path that `mrttaunt.src` uses) resolves the string's `Sound` ref and plays it. The
  method existed on `displayStringSvc()`, which is passed to `displayStringCore`'s callers but never
  spread onto `fxctx`, so the branch logged "no GetStringBlock service" and stayed silent.

The fixes are three one-line suppliers on `fxctx` (`playMovie`, `setMoveViewPort`, `getStringBlock`
through the TLK's `getStringBlock`), but the round's product is the **guard**:
`test/r2062-fxctx-seams.test.js` parses every `ctx.<name>` read (comments stripped) against the union of
what boot supplies — `fxctx.NAME =` assignments, the `const fxctx = {…}` literal, the `fxServices`
literal and the copied-key list — plus each plugin builder's own default context, and fails naming the
offending `file: ctx.name`. It was checked in both directions: removing `fxctx.playMovie` makes it fail.

Lesson for the pre-flight list: an optional call (`ctx.x?.()`) is the port's way of tolerating a seam a
_test_ does not supply, and it is exactly what makes a _production_ miss invisible. When a seam name is
new, grep the whole boot for it — supplied to one consumer is not supplied to all of them.

Verified: `npm test` **7974 passed / 0 failed / 211 skipped**; `npm run test:data` **8185 passed / 0
failed**; `npm run check`, `npm run build:web`, `npm run port:report` (port-depth `--check`: 0 drifted,
0 unresolved).

## 2026-12-07 · r2063 — a process static turned into a phantom seam: `GameControl::DebugFlags`

The seam hunt from r2062 continued one bag further out: not a handler's `ctx.*` but the `services.*`
the world reads. A scan of every `.services.<name>` read in `packages/engine/src` against what any bag
or `svc()` literal supplies turned up a small set of names with no supplier anywhere; reading them
separated the legitimate ones (host seams: `savePath`, `movieBuffer`; `?? fallback` threads:
`stepTime`, `getGameData`, `createActor`; documented deviations: `honourCoverAnims`) from one that is a
plain dead law.

`GameControl::DebugFlags` is a **process static** upstream (`GameControl.cpp:80`), seeded from the INI's
`GCDebug` by `Interface::SetupInputStatics` (`Interface.cpp:325`) and flipped by the cheat keys
(`GameControl.cpp:1117–1130`). Three readers ask it: `Map::IsVisible`/`IsExplored`
(`Map.cpp:2711–2719`) and `MapControl::DrawSelf` (`MapControl.cpp:151`). The port keeps the static
(`GameControl.DebugFlags`, `Interface.js:874` seeds it) but its readers go through a service seam,
`this.services.getDebugFlags?.()`, and nothing supplied it — not boot, not a host, not a test. So the
debug fog views (`DEBUG_SHOW_FOG_INVISIBLE` 0x1000, `_UNEXPLORED` 0x0800) were inert: `IsVisible` always
answered from the bitmap, `DrawSelf` always painted fog.

The fix is one line on `mapServices`, read live rather than captured, because the cheat keys mutate the
static at runtime: `getDebugFlags: () => GameControl.DebugFlags`. The pin is a real-data one
(`r2063-debug-flags.test.js`): boot the demo, load AR0602, set/clear the static and watch
`IsVisible`/`IsExplored` flip — checked in both directions (removing the supplier fails both tests).

The general lesson has a second half now. r2062 said _a seam supplied to one consumer is not supplied to
all of them_; r2063 adds _a seam wrapping a process static must wrap the static itself_ — a `?? 0`
fallback on a debug/option static is not tolerance, it is a law that cannot be turned on.

## 2026-12-07 · r2064 — the flag-name bridge gets a pin, and the ratchet is turned

Two small pieces of housekeeping that make the gate honest, both found by reading rather than by a
failing test.

**1. The GFFlag loader's case bridge.** `Interface::LoadGemRBINI` sets every flag from its
`[resources]` key and clears it otherwise (`Interface.cpp:1584–1591`), so the _spelling_ is the law. The
port keeps upstream's key names in one table (`core/Interface.js` `game_flags`, `"HasBeastsIni"`,
`"HasPartyIni"`), while the vendored `unhardcoded/*/gemrb.ini` files spell those two `HasBeastsINI` and
`HasPartyINI`. It works only because the INI tag keeps a case-insensitive key map (`INIImporter`'s
`set`, the _tag_ map — `INIImporter.cpp:60–65` is just the section lookup), and nothing pinned that. If
the map went away, `HAS_BEASTS_INI`/`HAS_PARTY_INI` would silently read false and both INI-driven laws
(beast.ini quests/bestiary reload, iwd2 Party.ini) would stop. `r2064-flag-name-case.test.js` pins the
loop in both spellings plus the real vendored `bg2ee/gemrb.ini` (HAS_EE_EFFECTS on,
EnhancedEffects/3EdRules off — the file's own values).

**2. The verification ratchet.** `verify-status --strict` has printed "improved to 969 verified … run
`--update-baseline` to ratchet" for several rounds; the baseline file still said 965, so the gate only
hinted. It now records **969 verified / 0 unsupported**: a lost pin fails `npm run check` instead of
printing advice. This is the deliberate direction for that file — it may only rise unless a round lowers
it on purpose with a reason here.

Verified: `npm test` **7978 passed / 0 failed / 211 skipped**; `npm run test:data` **8189 passed / 0
failed**; `npm run check` (with the new floor), `npm run build:web`, `npm run port:report`.

## 2026-12-07 · r2065 — a symbol census is not a binding census

r1336 pinned the _registry_: every link name in upstream `GameScript.cpp`'s trigger/action/object/IDS
tables has an engine link behind it. That is a statement about our link arrays. It says nothing about
whether the game's own `Action.IDS` can _reach_ those links — and the two answers differ, by design:

`FindLink` (`GameScript.cpp:1285–1297`) takes the IDS symbol name up to its `(`, then accepts the first
link whose name matches for that many characters. So a row binds only to a link **at least as long** as
its symbol. A registered link that is shorter than the shipped symbol is unreachable for that row, and
upstream logs the row as unbound (`:1443,1498,1550 "Couldn't assign function to {}"`). The registry
census cannot see this; only a boot over the real IDs can.

Measured on stock BG2:EE: actions bind **395 of 472** dispatch slots, triggers **244 of 269**, and the
entire setup emits exactly four diagnostics — `37 followpath`, `override 93 leaveareaname` and
`override 399 applyspellpointres` twice (the row is in `Action.IDS` _and_ the override table). All four
are **parity, not gaps**: the oracle has no `followpath` or `applyspellpointres` link at all, and for
`leaveareaname` it registers only the shorter `leavearea` (`GameScript.cpp:779`), so its own prefix
compare fails and it prints the same warning. No collision (`:1402,1463,1518`), synonym
(`:1441,1495,1547`) or out-of-range (`:1395,1456,1511`) line appears on stock data at all.

`r2065-script-bindings-census.test.js` pins that read-out: the exact four-row unbound multiset, ratchet
floors on both bound counts, and zero wrong-bind diagnostics — a collision would mean `actionAliases` lost
an EE synonym, a synonym line that a row bound to the wrong id, "too high" that the opcode decode broke.
Mutation-checked: a bogus expected row fails the multiset test and leaves the second green.

The transferable rule: pin a law at the data it runs on, not only at the table it came from. A handler
the game's own IDS can never reach is a dead port that every registry test passes.

Verified: `npm test` **7980 passed / 0 failed / 211 skipped**; `npm run test:data` **8191 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2065 — a symbol census is not a binding census

r1336 pinned the _registry_: every link name in upstream `GameScript.cpp`'s trigger/action/object/IDS
tables has an engine link behind it. That is a statement about our link arrays. It says nothing about
whether the game's own `Action.IDS` can _reach_ those links — and the two answers differ, by design:

`FindLink` (`GameScript.cpp:1285–1297`) takes the IDS symbol name up to its `(`, then accepts the first
link whose name matches for that many characters. So a row binds only to a link **at least as long** as
its symbol. A registered link that is shorter than the shipped symbol is unreachable for that row, and
upstream logs the row as unbound (`:1443,1498,1550 "Couldn't assign function to {}"`). The registry
census cannot see this; only a boot over the real IDs can.

Measured on stock BG2:EE: actions bind **395 of 472** dispatch slots, triggers **244 of 269**, and the
entire setup emits exactly four diagnostics — `37 followpath`, `override 93 leaveareaname` and
`override 399 applyspellpointres` twice (the row is in `Action.IDS` _and_ the override table). All four
are **parity, not gaps**: the oracle has no `followpath` or `applyspellpointres` link at all, and for
`leaveareaname` it registers only the shorter `leavearea` (`GameScript.cpp:779`), so its own prefix
compare fails and it prints the same warning. No collision (`:1402,1463,1518`), synonym
(`:1441,1495,1547`) or out-of-range (`:1395,1456,1511`) line appears on stock data at all.

The round also caught a defect in its own instrument, and that is the more useful half. The first cut of
`r2065-script-bindings-census.test.js` captured only `warning`/`error` from the boot logger, so the test's
`/is a synonym/` clause was checking a stream `CheckSynonym` never writes to — it logged `message`. It
passed for the wrong reason, and it hid the one deviation the real data does exercise: EE's `Action.IDS`
lists `RestParty()` _then_ `RestPartyEx(I:Gold*,I:HPBonus*,I:DisableMovie*)` at id 230, so the port's
first-wins walk reaches the `restpartyex` branch and replaces the classic handler
(`ScriptTables.js` `supersedes`) — the recorded GE-1 override, live and correct. The test now keeps
`message` too and pins both halves: exactly one supersede line, and `rt.actions[230]` **is** the
`restpartyex` handler object (not merely a handler that logs the right thing).

The transferable rules: pin a law at the data it runs on, not only at the table it came from (a handler
the game's own IDS can never reach is a dead port that every registry test passes); and check the
**capture level** of a log-based pin before trusting a zero count — an assertion that no `message`-level
line appeared, over a logger that never received `message`, is green for the wrong reason.

Verified: `npm test` **7981 passed / 0 failed / 211 skipped**; `npm run test:data` **8192 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2066 — the GUI scripts read 70 facade names that do not exist

`FA-22` (r2040) recorded that the `iwd2/` GUI-script family calls the facade with Python's capitalised
names (`svc.GetVar`, `svc.GetString`, `SetVar`, `GetCombatDetails`, …) while "no facade object defines a
capitalised key". Checking it was one measurement: `guiScriptSvc()` (`boot.js:5908`) ends with
`return installPythonBindings(svc)` (`GUIScript.js:4529`), which installs every row of upstream's
`GemRBMethods[]` table (`GUIScript.cpp:12810–13136`) — either as a wrapper or as an alias of a camel
seam (`PY_BINDINGS`). A live boot answers all of those names as functions, so the `iwd2/` calls resolve.
`FA-22` is **disproven**.

The same measurement, run in the other direction, found the real defect — 3× larger. Comparing every
`svc.<name>` the ported GUI scripts read against the live facade: **70 names, 254 code sites, are
`undefined` on it** (258 distinct names read in all). Two shapes:

- **20 names are the wrong spelling.** The upstream binding is installed and the script uses a
  camelCase form nobody defines — `setGlobal`/`SetGlobal`, `getGameVar`/`GetGameVar`,
  `useItem`/`UseItem`, `restParty`/`RestParty`, `getJournalEntry`/`GetJournalEntry`,
  `loadSymbol`/`LoadSymbol`. The fix needs no new behaviour: call the upstream name.
- **50 names are Python module helpers the port flattened onto `svc` and never wrote.** `getPC` (40
  sites) is `def GetPC()` at `GUISTORE.py:990` — a module-local helper, not a `GemRB` binding; the
  port's `GUIINV.js:93` calls it inside a colour-picker click, and `Container.js:109` passes
  `svc.getFont` (also undefined) to `setEncumbranceLabels` as a callback. Same for `optionsWin`,
  `portraitWin`, `actionsWin`, `refresh`, `canLevelUp`, …. One capitalised name,
  `Spellbook_GetKnownSpells` (`iwd2/CharOverview.js:245`), has no upstream `METHOD` row at all.
  These are a `TypeError` — or an `undefined` handed to a function — the instant the window path runs.

Why the suite never noticed: every GUI-script test builds its own `svc` fake, and the fake authors
exactly the names the module reads. That is `FA-22`'s hiding mechanism, one layer over, and it is the
reason the census has to run against the _real_ facade a boot returns, not a fake.

The round also caught its own instrument. The first scan matched raw file text and reported 74 names;
four of them — `selectAll`, `readTextFile`, `openBag`, `cantUseSpellbook` — appear only in doc comments
quoting the Python source. Stripping comments first gives 70. A pin built on the raw-text number would
break the day a comment was reworded.

Deliverables: [`audit-svc-names-r2066.md`](audits/audit-svc-names-r2066.md) (report first, rule 20, with the
per-name table and the fix order) and `r2066-svc-names.test.js` — a shrink-only allowlist of the 70
names over a live boot's facade, plus a check that the 20 upstream spellings behind the renames stay
bound. Mutation-checked: adding one `svc.zzzNowhere()` call to a GUI script fails the census.

Verified: `npm test` **7983 passed / 0 failed / 211 skipped**; `npm run test:data` **8194 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2067 — `FA-23` slice 1: the clock read the wrong bag

The r2066 census ranked `getGameTime` low (4 sites), but the count said nothing about the consequence:
the camel `getGameTime` is **not on the GUI facade at all** — it belongs to the _effect_ context the
opcode plugins receive. So every `svc.getGameTime?.() ?? 0` in the GUI scripts answered **0**: the BG2
and PST clock dials never left hour 0 (`Clock.py:30–52` paints `(hour+12)%24`), and the journal's editor
title always printed `0 days, hour 0, year …`.

The upstream name is `GetGameTime` (`GUIScript.cpp:4775–4782`, installed by `installPythonBindings`), and
the four call sites (`Clock.js:65,83`, `GUIJRNL.js:351`, `pst/Clock.js:29`) now use it. Two details make
this more than a rename:

- **The binding and the camel seam are not the same code.** The seam divides by
  `timeStruct.defaultTicksPerSec || 15`; the binding divides by `game.time?.defaultTicksPerSec ?? 15`.
  Upstream has no zero guard, so the binding is the faithful one and the port's `|| 15` was its own
  invention. Behaviour is identical on any real install (the INI always sets a non-zero value).
- **The camel name is still live — on the other object.** Renaming the fakes in `r1456`, `r1516` and
  `r1517` broke them, because those fakes stand in for the _effect_ seam, not the facade. They keep
  `getGameTime`; the GUI-script fakes (`r2022`, `r1655`, `r1702`, `gui-hud`, `gui-journal`) switched to
  the upstream key, and `gui-hud`/`gui-journal` now assert the real hour/day instead of 0.

`r2067-svc-getgametime.test.js` pins the law against a real boot: `svc.GetGameTime` is a function,
equals `Math.trunc(game.gameTime / defaultTicksPerSec)`, follows the clock on a second read (live, not a
snapshot), and `svc.getGameTime` is `undefined` — the two objects cannot re-merge silently.

Census after the slice: **69 names / 250 sites** (was 70/254), 19 of them the mechanical renames and 50
the unported Python helpers. The shrink-only allowlist in `r2066-svc-names.test.js` and the report
[`audit-svc-names-r2066.md`](audits/audit-svc-names-r2066.md) are updated together.

Verified: `npm test` **7985 passed / 0 failed / 211 skipped**; `npm run test:data` **8196 passed / 0
failed** (three runs; one earlier run reported a single failure while the fakes were mid-edit and did
not reproduce); `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2068 — `SetGlobal` had no variable store

`FA-23` slice 2 renamed the GUI scripts' `setGlobal`/`getGameVar` (24 sites) to the upstream
`SetGlobal`/`GetGameVar`. The rename is behaviour-safe on real data: the port's `ieVarsMap` folds keys to
upper case, exactly like upstream's `unordered_map<ieVariable, ieDword, CstrHashCI>` (`ie_types.h:108`),
so the camel seam's extra `.toUpperCase()` guarded nothing, and the binding's `Number(value) | 0` is what
`SetGlobal` stores anyway.

Switching the callers exposed why the binding had never been exercised, and it is `FA-24`: `SetGlobal`
resolved its store with `gs.getGame?.()?.variables ?? gs.variables`, and the port keeps the store on the
script runtime (`ScriptVariables`, `GSUtils.js:2147` — the peer of upstream's `GSUtils.cpp:1753–1795`),
so **both** lookups were `undefined` and every GUI `GemRB.SetGlobal` answered the logged refusal
`SetGlobal: no variable store`. The APPEARANCE disguise pair (`InventoryCommon.py:111,148`), PST's
Specialist (`GUIREC.py:810`) and the tutorial lesson flag therefore wrote nothing through the binding.
`boot.js`'s `guiScriptSvc()` now exposes `variables` — the same instance the script engine writes
through — so the binding addresses `game->locals` (GLOBAL), an actor's or an area's store through the
ported `ScriptVariables`, and `GetGameVar` reads back what `SetGlobal` wrote.

Two boundaries the slice had to draw, both from breaking tests:

- **A module-internal option bag keeps its camel keys.** `GUISAVE`'s `bindSaveWindow`/`saveTime`
  (`GUISAVE.js:113,136,272`) take `{ getGameVar }` from their callers and translate it to the facade's
  `svc.GetGameVar`. Renaming those test bags broke `r1661`; they are module contracts, not facade
  names, and only the sites reading the facade were renamed.
- **The host's facade bag is a second home for the same interface.** `apps/game/gui-window.js`
  answered `getGameVar` but not the upstream name, so the HUD journal (which reads
  `svc.GetGameVar("chapter")`) broke the moment the GUI script used the real name. The bag now supplies
  `GetGameVar` and the previously missing `SetGlobal`, both delegating to the engine's own seams.

`r2068-svc-globals.test.js` pins the law on a real boot: `SetGlobal` then `GetGameVar` under three
spellings of the name, an unknown variable reads 0, the engine seam and the binding share one store, and
the camel names are absent from the facade. Census 69 → **67 names / 231 sites** (17 mechanical, 50
helpers), report and allowlist updated together.

Verified: `npm test` **7987 passed / 0 failed / 211 skipped**; `npm run test:data` **8198 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2069 — `FA-23` slice 3: four bindings nothing called

Seven `svc.*` names moved to their upstream spellings (14 sites): the journal trio
(`GetJournalSize`/`GetJournalEntry`/`SetJournalEntry`, `GUIScript.cpp:4985–5121`), `SetMapnote`,
`RevealArea`, `SetMouseScrollSpeed` (`:11559–11569`) and `UpdateTooltipDelay`. The journal trio is a
straight swap because both the binding and the port's seam call the same three helpers
(`plugins/GUIScript/GUIScript.js:2064/2079/2106`). The other four had **no** camel seam on the facade
at all, so their old call sites (`svc.setMapnote?.()`, `svc.revealArea?.()`, `svc.setMouseScrollSpeed?.()`,
`svc.updateTooltipDelay?.()`) were the `?.`-with-default no-op shape: map notes never appeared, the
unexplored fog never cleared, and the GUIOPT sliders changed nothing.

`r2069-svc-bindings.test.js` pins the surface: all seven are facade members, their camel spellings are
absent, the map bindings answer `null` with a _named_ console refusal on a menu boot (`SetMapnote: no
map`, `RevealArea: no map` — rule 12), an empty journal reads 0, and both GUIOPT setters are callable.

**One rename was reverted, on evidence.** `createMovement` (2 sites) has a facade-visible binding, but
the host drives travel through its own `windowServices` bag: pointing the module at `svc.CreateMovement`
made the _engine_ binding run instead of the host's seam, and the GUIW10 travel test lost its
`prepareArea` request (`gui-guima.test.js:1383`) — the module consumed the click and the binding failed
before the host path could. That is a host-seam question (which bag the GUI scripts receive), not a
rename, so `createMovement` stays in the allowlist for its own round.

The slice also drew the census's own limit: a text scan cannot tell _which_ bag a `svc.<name>` is read
from, and several of the remaining rows are local-bag contracts rather than facade names (`leaveStore`
on the store bag, `refresh`/`portraitWin` on window bags). A rename that ignores ownership trades a
no-op for a wrong-law.

Census 67 → **60 names / 217 sites** (10 mechanical, 50 helpers). Verified: `npm test` **7991 passed /
0 failed / 211 skipped**; `npm run test:data` **8202 passed / 0 failed**; `npm run check` (970 mechanical
ports, 0 unsupported markers), `npm run build:web`, `npm run port:report` (no report change).

## r2070 — FA-23 slice 4: the GUI scripts get ONE facade, and `RestParty` speaks StrRefs

Eight more `svc.*` call sites moved to the upstream spelling: `getCombatDetails` → `GetCombatDetails`,
`getPlayerPortrait` → `GetPlayerPortrait`, `setEquippedQuickSlot` → `SetEquippedQuickSlot`, `useItem` →
`UseItem`, `loadSymbol` → `LoadSymbol`, `prepareSpontaneousCast` → `PrepareSpontaneousCast`,
`runRestScripts` → `RunRestScripts`, `restParty` → `RestParty`. `RestParty` is also called positionally
now (`MenuWindow.py:319` `GemRB.RestParty(15, dream, 1)`) instead of with an options object the binding
never parsed. Three of the eight are the _actor_ trio: the port's GUI scripts hold Actor objects where
upstream holds a global id, and `GetPlayerPortrait` now accepts both (the same duck-typed bridge
`actorOf` makes at `GUIScript.js:2516`; `GUIScript.cpp:6029–6075` parses an int). Renaming an Actor's
own method was the trap this slice hit: `Actor::UseItem` (`Actor.cpp:9819`) is a different API, and a
blanket rename of a test fake's `pc.useItem` produced `actor.useItem is not a function` out of
`hasSpecialItem` — only _facade_ reads get renamed.

**FA-25 (fixed here): the host had a second facade.** Running the HUD path after the rename showed the
Rest button no longer running the party's pre-rest scripts. The cause was structural, not a typo:
`apps/game` bound the ported GUI scripts to a hand-written camelCase bag, so _every_ upstream-spelled
read (`svc.RunRestScripts`, `svc.RestParty`, `svc.GetGameTime`, …) was `undefined` on the only path a
player uses, while the r2066 census — which measures `eng.guiScriptSvc()` — stayed green. The
module-facing bag is now `{ ...eng.guiScriptSvc(), ...hostSeams }`, so host and headless boot hand the
scripts the same facade and the census keeps meaning something.

The hooks bag stays host-only on purpose. The engine facade carries `playMovie` and `runGUIScript`,
which route _back_ into `guiHooks.windowServices`: spreading the facade into the hook made
`playGameMovie` call itself through `windowServices.playMovie` until the stack overflowed (rule 21 —
bounded by construction now: hooks = host seams only). That is a marked port addition, not an upstream
shape: GemRB has one `GemRB` module and no second provider to get wrong.

**FA-26 (fixed here): `RestParty.ErrorMsg` was a `strings.2da` row name, not a StrRef.** The port's
`Game.canPartyRest` reports the row it refused on (`Game.js` — a documented deviation), and the binding
returned it raw, so `MenuWindow.py:331` `DisplayString(info["ErrorMsg"], ColorRed)` and PST's error
window (`:321–329`) resolved nothing: a refused rest drew no text. Upstream's `*err` is a StrRef
(`DisplayMessage::GetStringReference(HCStrings::…)`, or `ieStrRef(fx->Parameter1)` at `Game.cpp:1758`).
The row → StrRef step now lives in the binding (`plugins/GUIScript/GUIScript.js` `restParty`, with the
generic MayNotRest fallback of `GUIScript.cpp:11611–11617` and a logged refusal when `strings.2da` is
missing); boot's duplicate `restErrorRef` is deleted and `boot.js` delegates — one canonical home (rule 4).

Pins: `r2070-svc-actor-bindings.test.js` (REST-1…5: row → StrRef, numeric passthrough, fallback,
Area|NoRepeats masking, logged no-game refusal; PORTRAIT-1/2: Actor object and party id) and the
shrunk census (`r2066-svc-names.test.js`, allowlist 60 → **52 names / 205 sites**, plus a
`RENAMED` list so a drifted call site fails). `apps/game/hud-entergame.test.js` pins the host half: the
dream script owns the rest again, and the refusal reaches the stock message pane.

Census **60 → 52**; FA-23 is 18/70 names done. Verified: `npm test` **7998 passed / 0 failed /
211 skipped**; `npm run check:fix && npm run check`; `npm run build:web`; `npm run port:report`.

## r2071 — FA-23 slice 5: `getPC` and the store shopper that never was

The biggest remaining name in the census, 42 sites. Upstream defines `GetPC()` exactly once
(`GUISTORE.py:990–1008`) and every other module calls `GemRB.GameGetSelectedPCSingle()` directly
(`GUIRECCommon.py:57,123…`, `InventoryCommon.py:35,48,70…`, `bg2/GUIINV.py:108,130`,
`PaperDoll.py:331`, `GUIPortraitCommon.py`, `pst/GUIINV.py`, `iwd2/GUIINV.py`). The port had flattened
all 42 onto a facade-level `svc.getPC` — a name that exists nowhere — so **every consumer of the
selected PC got `undefined`**: the store panes had no shopper at all (FA-27: `undefined` reached
`getSlotItem`, the buy/sell/steal handlers and `GulpDrink`), `InventoryClosed` and the drag handlers
threw, and the records/portrait pages fell back to their constructor actor.

The fixed shape follows upstream: the 17 store reads go through the module's own `storePC()` — the r1702
port of `GetPC`'s PC-change law (four indices, `closeRighthandStore`, unselect) — and the other 25 call
`svc.GameGetSelectedPCSingle()`. Two port laws had to be re-seated as a consequence, both found by tests:

- `openStoreWindow` now seeds `PreviousPC`. Without the seed a shopper left over from the _previous_
  store fired the reset **inside** `GulpDrink`'s own `GetPC` call, zeroing `TopIndex` between "read the
  row" (`TopIndex + row`) and "charge for the row": the tavern test caught it paying for the wrong drink.
  `GUISTORE.py:993–1007` is the same trap upstream; its `PreviousPC` is the module global, and the port's
  module outlives a store, so the open is the equivalent of a fresh interpreter.
- `Store::IsItemAvailable` accepts `services.GameGetSelectedPCSingle` ahead of its camel fallbacks.
  `Store.cpp:59` uses `game->GetSelectedPCSingle()`; GUI callers hand the facade in, so the binding is
  the faithful name to read first (the camel pair stays for engine-side callers, marked as a port fallback).

Pin: `r2071-svc-getpc.test.js` — GETPC-1 is a _source-shape_ scan (no `svc.getPC` / `services.getPC` reads
anywhere in `GUIScripts/`), GETPC-2/3 pin `storePC`'s binding read, its reset and the open's seed. GETPC-1
was mutation-checked by re-introducing one call site in `GUIREC.js` (fails, then restored). Behaviour stays
pinned by `r1666`/`r1690`/`gui-inventory`/`gui-records`.

The lesson worth keeping: **a ported helper that nothing calls is not a ported law.** `storePC` existed and
was correct; two of nineteen call sites used it. Grepping the helper's name across its module is now part
of reading a slice before declaring it live.

Census **52 → 51 names / 205 → 163 sites**; FA-23 is 19/70 names done. Verified: `npm test` **8001 passed /
0 failed / 211 skipped**; `npm run test:data` **8212 passed / 0 failed**; `npm run check:fix && npm run check`;
`npm run build:web`; `npm run port:report`.

## r2072 — FA-23 slice 6: `getFont` becomes a declared port addition

The fourth-largest census name (34 sites) is the first one that is **not** a misspelling of a GemRB
binding. There is no `GemRB.GetFont` upstream: `core->GetFont` is C++-internal, and every binding that
takes a font ResRef resolves it itself (`Control_SetFont`, GUIScript.cpp:2552–2572; the TextArea/Label
constructors, :2005–2015; `SetButtonFont`, :2563). Upstream's scripts never need a Font because they hand
over the _name_: `Button.SetFont("NUMBER")`, and `Window.CreateLabel(id, …)` → `CreateSubview`
(`GUIClasses.py:154–158`) → `GemRB.CreateView(id, IE_GUI_LABEL, frame, "NUMBER", text, flags)`
(`GUIClasses.py:352–355`).

The port's label helper — `createButtonLabel(button, id, font, text, flags)`, the `Button.CreateLabel`
port in `InventoryCommon.js` — takes the resolved Font, and 34 call sites read it from `svc.getFont(...)`.
That name existed nowhere, so every one of them handed `undefined` to the text painter: the container,
store, spellbook and portrait labels drew nothing, and the PST icon fonts were unset.

Decision, in two parts:

- **`getFont` is a port addition**, declared as such in `boot.js` `guiScriptSvc()` and wrapping
  `Interface::GetFont` (Interface.cpp:1665–1672) over the fonts.2da map, with a logged miss. It is the
  thinnest seam that lets the ported label helper keep upstream's _effect_ while our label creation is a
  module helper instead of a Python wrapper. `Control_SetFont` stays the preferred path wherever a script
  is setting a control's font, which is what upstream's call sites actually do.
- **The five sites that match an upstream `Button.SetFont(...)`** now call the real binding
  (`svc.Control_SetFont`): `Container.py:156,165,183`, `PortraitWindow.py:185`,
  `InventoryCommon.py:1075`. The remaining 29 are label construction and `createView` font options, where
  no upstream binding exists to route through.

Pin: `r2072-svc-font.test.js` — FONT-1 resolves `NUMBER` on a real BG2:EE boot and checks the Font's
metrics surface, FONT-2 asserts an unknown ResRef is a quiet `null` with a logged line (rule 12), and
FONT-3 asserts `GetFont` is **not** in `GemRBMethods[]` (`PY_BINDINGS`), so the deviation cannot silently
become "a binding we forgot to port".

Census **51 → 50 names / 163 → 129 sites**; FA-23 is 20/70. Verified: `npm test` **8004 passed / 0 failed /
211 skipped**; `npm run test:data` **8212 passed / 0 failed**; `npm run check:fix && npm run check`;
`npm run build:web`; `npm run port:report`.

## r2073 — FA-23 slice 7: `PlaySound`'s int arm, and the name invented for it

`GemRB.PlaySound` parses its arguments twice (`GUIScript.cpp:3746–3773`): an **int** first argument is a
defsound.2da row and goes to `PlayDefaultSound(index, channel)` (`:3750`), with the channel defaulting to
GUI (`:3743`) and a channel _name_ resolved through `AudioSettings::GetChannelByName` (`:3747–3749`);
anything else is a sound ResRef played with the ScreenAction preset.

The port had only the ResRef arm under `playSound`, and the GUI scripts called the index arm on
`svc.playDefaultSound` — an invented name, defined nowhere, at five sites. So the identify chime
(`InventoryCommon.py:979,992`), the stolen/sold stings (`GUISTORE.py:1595,1132`) and the drunk slur
(`:1929`) never played at all: a `?.()` on an undefined member is exactly the silent shape rule 12
forbids, and no test could see it because every GUI-script fake authored the name the module read.

Fixed by giving the facade the whole binding: an int goes to `playDefaultSoundIdx(index, channel)` with
GUI as the default and name resolution when a string channel is passed; a ResRef still delegates to the
host's audio seam (the browser has no SDL mixer, so that arm stays a platform seam, not engine code).
The five call sites now say `svc.PlaySound(...)` — the upstream spelling.

Pin: `r2073-svc-playsound.test.js` — SOUND-1 intercepts the installed `AudioPlayback` and asserts
`PlaySound(30)` → `playDefaultSound(30, SFXChannel.GUI)`; SOUND-2 asserts a channel name resolves to a
non-default channel; SOUND-3 asserts a ResRef reaches the host seam; SOUND-4 is a source scan proving the
invented name is gone from `GUIScripts/`.

Census **50 → 49 names / 129 → 124 sites**; FA-23 is 21/70. Verified: `npm test` **8007 passed / 0 failed /
211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2074 — FA-23 slice 8: `CanLevelUp`, one bool law in three invented shapes

Upstream has no `GemRB.CanLevelUp`. The level-up check is the _script-layer_ function
`LUCommon.CanLevelUp(actor)` (`LUCommon.py:80–128`) and it returns a **bool** — demo pack off, then the
class row, multiclass/dual-class placement, level-drain/hold, and the class XP table. Three GUI scripts
read it: `GUIREC.py:108`, `PortraitWindow.py:338`, `pst/GUIREC.py:125–129`.

The port read `svc.canLevelUp`, defined nowhere, and the three sites had already drifted into three
different shapes: `Boolean(fn(pc))` in the portrait, a `capability()` probe in GUIREC that tolerates
either a bool or `{can}`, and `fn(pc)?.can` in PST. On a real boot all three were `undefined`: the
portrait's level-up icon never lit and the PST records page never enabled Level Up. That divergence is
itself the tell — three shapes for one value means the law was never placed anywhere.

Fixed by exposing `canLevelUp(actor) → bool` on the GUI-script facade over the already-ported
`core/LevelUp.js` law (which carries the LUCommon arms plus the boot-injected GameCheck opts, r1648), and
normalising the three call sites to that bool. It stays a **port addition** (like `getFont` in r2072)
because upstream's function lives in a Python module the port flattened into its shared `*Common.js`
layer; the doc block in `boot.js` says so and cites `LUCommon.py:80`.

Pins: `r2074-svc-canlevelup.test.js` — LEVELUP-1 the facade answers a `boolean`, not an object;
LEVELUP-2 the XP threshold decides (0 XP false, 10M XP true on a fighter); LEVELUP-3 a missing actor is
`false`, never a throw. `r2039-pst-guirec.test.js`'s fake now returns the bool, matching upstream.

Census **49 → 48 names / 124 → 121 sites**; FA-23 is 22/70. Verified: `npm test` **8011 passed / 0 failed /
211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2075 — FA-23 slice 9: `GetCombatDetails` had three names, and the camel one lost the report

`GemRB.GetCombatDetails(globalID, leftOrRight)` is one binding (`GUIScript.cpp:12089–12179`): it masks
the hand flag (`leftorright & 1`), picks `actor->weaponInfo[leftorright && actor->IsDualWielding()]`,
and returns the AC / `ToHitStats` / `DamageStats` / `Style` dictionary. The port reached it under three
spellings — `svc.GetCombatDetails` (the installed binding), `svc.getCombatDetails` (removed at r2070) and
`svc.combatDetails`, which exists nowhere upstream.

The three surviving sites are exactly upstream's three uses: the records sheet (`GUIREC.py:257` →
`GUIREC.js:758`), the dual-wield offhand "to hit" row (`GUIREC.py:429` → `GUIREC.js:555`), and
`GetACStyleBonus` (`GUICommon.py:783` → `GUICommon.js:208`), which decodes `cdet["Style"] % 1000` for
the style row and `// 1000` for the specialisation stars before reading `stylbonu.2da`. On a real boot
all three read `undefined`, so the offhand row silently repeated the main-hand total
(`?? { Total: tohit.Total }`) and the weapon-style AC bonus was always `0` — which is upstream's
`if not cdet: return 0` arm, the one reserved for a dead actor.

Renamed to `svc.GetCombatDetails` at all three sites. `getACStyleBonus` keeps upstream's shape by
taking the lookup as a parameter (`getACStyleBonus(actor, gameData, svc.GetCombatDetails)`) rather than
reaching for the facade itself, so `GUICommon.py:778–791`'s "hand the law in" structure survives.

The round also corrected the census's own arithmetic. The report's site totals had been carried forward
as successive decrements; a full recount against `HEAD`'s sources read **123**, not the 121 the r2074
row quoted, so `audit-svc-names-r2066.md` now marks the recalibration explicitly and every later row
quotes a measured number.

Pins: `r2075-svc-getcombatdetails.test.js` — COMBATDETAILS-1 the facade answers an object with
`ToHitStats`; COMBATDETAILS-2 an actor and a global id answer the same report through
`GET_ACTOR_GLOBAL`'s `> 1000` rule (`GUIScript.cpp:123–130`); COMBATDETAILS-3 the hand flag changes the
report; COMBATDETAILS-4 a source scan proves no camel `combatDetails` survives in any of the three
script families. The GUI-script test fakes were renamed with it (`gui-control-window`, `gui-inventory`,
`gui-records`, `r1893-guiinv-refresh`).

Census **48 → 47 names / 123 → 120 sites**; FA-23 is 23/70. Verified: `npm test` **8015 passed / 0 failed /
211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2076 — FA-23 slice 10: nineteen token writes behind an `?.`

GUI scripts write TLK tokens with `GemRB.SetToken(name, value)` (`GUIScript.cpp:3909–3922`). The
binding's shape is the whole law: `Py_None` **erases** the entry (`:3915–3917`), anything else is
stored as its string form (`PyString_AsStringObj`, :3918). There is no `GetTokenDictionary` in
`GemRBMethods[]` at all — `Interface::GetTokenDictionary` (`Interface.cpp:2016–2019`) is C++-internal.

Four scripts nevertheless reached for `svc.getTokenDictionary?.()`, which is `undefined` on a real
boot, so the optional call swallowed 19 writes: the records sheet's `CLASS`/`LEVEL`/`EXPERIENCE`/
`NEXTLEVEL` header (`GUIREC.py:291,316–323,346–354,364–390` → 15 writes), the priest bonus-slot
`SPELLLEVEL` (`GUIRECCommon.py:577`), the HLA points counter (`bg2/LUHLASelection.py:181`) and the
spell picker's `number`/`SPELLLEVEL` (`LUSpellSelection.py:372,476`). Every TLK string that embeds
those tokens painted the raw `<CLASS>`/`<LEVEL>`/`<number>` text.

Fixed by calling `svc.SetToken` at the four sites. The seam itself was also wrong: it stringified
`null` into `"null"` instead of deleting, so both facade bags (the option bag and the GUI-script bag)
now install one `setTokenSeam` over the one shared dictionary — upstream has exactly one.

Pins: `r2076-svc-settoken.test.js` — SETTOKEN-1 `SetToken` → `GetToken` → `eng.getTokenDictionary()`
(the dictionary `Interface::GetString` substitutes from); SETTOKEN-2 a `null` value erases, and
`"null"` never appears; SETTOKEN-3 a number stores its printed form; SETTOKEN-4 a source scan proves
no GUI script reads a dictionary accessor while the four writers call `SetToken` (19 writes).

Known divergence left for the next slice: `GUICommon.setCurrentDateTokens` /
`setGamedaysAndHourToken` still write through `game.services.getTokenDictionary()` (the engine's own
`core->GetTokenDictionary`), and `Clock.js:66` calls `svc.setGamedaysAndHourToken?.()` — a host-bag
name no facade defines, so the clock tooltip's `<GAMEDAYS>`/`<HOUR>` never refresh. Folding those
into `svc.SetToken` and pointing `Clock.js` at the ported `GUICommon` function is r2077's work.

Census **47 → 46 names / 120 → 116 sites**; FA-23 is 24/70. Verified: `npm test` **8019 passed / 0
failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2077 — FA-23 slice 11: the clock's date law lived in the host

`Clock.py:48–51` refreshes the dial's tokenised tooltip by calling the **module** function
`GUICommon.SetGamedaysAndHourToken()` — a plain import, no engine seam. The port's `Clock.js` asked the
host instead (`svc.setGamedaysAndHourToken?.()`), which had two consequences: the law lived in
`apps/game/gui-window.js`, so a headless boot never refreshed the tokens and the clock tooltip showed
raw `<GAMEDAYS>`/`<HOUR>`; and the host version additionally ran
`setCurrentDateTokens(pc.PCStats, …)` (a party-date write) as a side effect of a _clock_ refresh, which
upstream never does at that point.

The helpers themselves were shaped around a back channel: `setCurrentDateTokens(stats, game, time,
getString)` and `setGamedaysAndHourToken(game, getString)` reached for `game.services` and a `Time`
object. Upstream reaches the `GemRB` global: `GetGameTime()` — which returns SECONDS
(`GUIScript.cpp:4775–4782`) — `GetString`, and `SetToken` (`:3909–3922`). Both are now
facade-shaped, refuse with a logged line when a seam is missing (rule 12), and write through
`svc.SetToken`. `Clock.js` imports `setGamedaysAndHourToken` from `GUICommon.js`; the host seam, its
bag entry and the two `apps/game` imports are deleted. `svc.time` — a fabricated payload two call
sites read off the facade — disappears with the refactor.

Three tests changed shape with the law: `r1626` and `r1655` now hand the helper a facade, and the
`gui-spellbook-window` pin no longer asserts that closing a spell page writes `GAMEDAYS` (that was the
host stand-in's side effect, not upstream's behaviour). `gui-records`, `r1980`, `r2040` and
`ee-real-data` fakes gained the two seams their modules now ask for.

Pin: `r2077-clock-date-tokens.test.js` — CLOCKTOKENS-1 the seven date tokens from game seconds;
CLOCKTOKENS-2 `UpdateClock` refreshing them against a real `Button` dial; CLOCKTOKENS-3 the refusal is
logged, not silent; CLOCKTOKENS-4 `Clock.js` imports the module law and `apps/game` declares no such
seam; CLOCKTOKENS-5 no GUI script reads `svc.time`.

Census **46 → 44 names / 113 sites** (116 → 113); FA-23 is 26/70. Verified: `npm test` **8024 passed /
0 failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2078 — the 79 camel token readings move onto the binding

Upstream has exactly two token bindings: `GemRB.SetToken(name, value)` (`GUIScript.cpp:3909–3922`,
`Py_None` erases, everything else stringified) and `GemRB.GetToken(name)` (`:4023–4034`, None when
missing). The port's scripts spelled the pair five ways on five receivers: `svc.setToken` (48 sites),
`services.setToken` (11), `svc.gs.setToken` (3), `svcInner.setToken` (1) and `svc.getToken` (16), plus
one string-keyed dispatch (`call(svc, "setToken", …)` in `iwd2/SPPartyFormation.js:204`).

All 79 now name the binding. The census could not see this family — `setToken`/`getToken` are the
port's own camel seams and therefore _resolve_, so they never entered the unbound count (44 names /
113 sites, unchanged). That is precisely how FA-32 hid last round: a writer that looked camel-local.

There was no behavioural defect to fix. A live probe (`gs.setToken("ITEMNAME", …)` →
`eng.getTokenDictionary().get("ITEMNAME")`) proved the three `svc.gs.*` sites wrote the same
`Interface` dictionary the facade writes, so the store rows' ITEMNAME/ITEMCOST substitute either way.
The round is rule-11 consistency and is recorded as verified-clean in `found-issues.md`, so nobody
re-audits it as a suspected store bug.

The sweep surfaced two test shapes that matter for future renames: fakes that run
`installPythonBindings` (`r1977`) must keep the **camel** seam, because `PY_BINDINGS` aliases the
binding onto it (`SetToken: "setToken"`); and the port's own helper bags (`saveTime`'s
`{ getString, getGameVar, getToken }`) are not facades at all — their camel keys are correct.

Pin: `r2078-svc-token-spellings.test.js` — no camel token read in any script family; the live facade
round-trips both bindings through one dictionary (`null` when missing); the store rows write through
the facade and never through the engine-side `guiScript`; the string-keyed dispatch names the binding.

Census unchanged at **44 names / 113 sites**; FA-23 stays 26/70. Verified: `npm test` **8028 passed /
0 failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2079 — FA-23 slice 12: the store's backpack accessor, and the row/id law underneath it

Four store-window sites (`GUISTORE.js:417,606,793,1178`) read `svc.getBackpack()`, a name no facade
defines, so opening a store, the identify picker or the steal pane threw a `TypeError` on a real boot
(the unit suite hid it: every store fake authored `getBackpack`). The callers had also drifted apart
about what they wanted — two the filled backpack, one the empty rows, one both counts.

The law is `GemRB.GetSlots(pc, SLOT_INVENTORY[, flag])` (`GUIScript.cpp:8993–9050`): the slot-table
rows whose type matches the mask, `flag > 0` filled (the default), `0` all, `< 0` empty. Upstream's
five store calls are `GUISTORE.py:451` (filled, the party column), `:1239` (`-1`, the empty rows behind
the bag button), `:524` (identify) and `:616` (steal). All restored; the binding now also applies
GET_ACTOR_GLOBAL's id law (`:123–130`), so a party slot, a global id and a live actor resolve alike.

**The larger find (FA-35, left `open`):** `GetSlots` answers slot-TABLE ROWS (upstream pushes the loop
index, `:9029`), while the inventory is keyed by slot ID, and `GemRB.GetSlotItem(globalID, idx[,
translated])` translates via `core->QuerySlot` unless `translated` is set (`:8851`). The port's
`getSlotItem` seam never translates — it always behaves as `translated=1`. Real BG2:EE data makes the
difference unavoidable: 39 slot-table rows, essentially none of which maps to itself (row 0 → id 10,
row 22 → id 18). So every ported script that hands a GetSlots row to `GetSlotItem` reads the wrong
slot. r2079 fixes the four store sites with an explicit `slotIds()` translation citing
Interface.cpp:2813–2819, and the seam plus the remaining callers get their own round — that one needs a
per-site decision (which space each site speaks), not a blanket change.

Pin: `r2079-svc-getslots.test.js` — the three flag arms partition the backpack; a party slot, a global
id and a live actor answer the same rows; the four store sites call the binding with upstream's flags;
`svc.getBackpack` was never defined. `gui-inventory`'s harness now delegates `GetSlots` to the real
binding and derives its column order the same way the store does.

Census **44 → 43 names / 113 → 109 sites**; FA-23 is 27/70. Verified: `npm test` **8032 passed / 0
failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## 2026-12-07 — r2080: `GetSlotItem` speaks two index spaces, and its dict is not a `CREItem`

`FA-35`/`FA-36`. `GemRB.GetSlots` answers slot-table **rows** (`GUIScript.cpp:8993–9050`) while the
identity machinery and `Inventory` are keyed by slot **id**; `Interface::QuerySlot`
(`Interface.cpp:2813–2819`) is the binding between them. Upstream's `GetSlotItem`
(`GUIScript.cpp:8837–8880`) therefore translates its index through `core->QuerySlot` **unless** the
caller passes the optional third argument, and it answers a dictionary, not the item.

The r2079 store round found the seam translating differently: it passed the argument straight into
`inventory.getSlotItem`, i.e. it always behaved as `translated=1`. On real BG2:EE data the two spaces
differ for essentially every one of the 39 slot-table rows (row 0 → id 10, row 22 → id 18), so the
first counter row a store script read was the wrong item.

Decision: the facade seam stops re-deciding the law and delegates to the already-ported
`plugins/GUIScript/GUIScript.js` `getSlotItem`, which carries the translation (`:8851`), the
`GET_ACTOR_GLOBAL` id law and the `translated` flag. Each script site keeps the space it actually
speaks: `GUICommonWindows.js:150` passes a row from `GetSlots`, `iwd2/GUIREC.js:1331` passes a
translated id, `:1343` a row from `GetEquippedAmmunition`. That is upstream's own split, not a
convention we invented.

The dict it returns was wrong in a second way (`FA-36`): the port answered the raw `CREItem`, and the
engine helper's dictionary omitted `LauncherSlot` (`:8855–8858`, `Inventory::FindSlotRangedWeapon`,
reset to 0 when the slot is the fist slot). The BG2:EE panes read only `ItemResRef`/`Flags` and so
never noticed; the iwd2 weapon pane's ammo line reads `Usages0`/`Header`/`LauncherSlot` and got
nothing. The dict is now complete: `ItemResRef`, `Usages0–2`, `Flags`, `Slot` (the index as passed),
`Header` (`PCStats->GetHeaderForSlot`), `LauncherSlot`.

Trap worth recording for every future facade seam: it must be a **method**, not a
`(gs, …)`-shaped arrow. `installPythonBindings` resolves the camel alias through
`callAlias(svc, name, impl, args)` → `impl.apply(svc, args)`, so a function whose first parameter is
the facade reads the script's first argument instead. The pin caught it immediately
(`getSlotItem(4001, 0)` → `undefined`), but the shape is easy to write again for the ~40 names still
queued.

Pins: `r2080-svc-getslotitem.test.js` — SLOTITEM-1 (row vs `translated=1` id agree, and asserts
`row !== id` on real data), SLOTITEM-2 (wrong index space answers null), SLOTITEM-3 (dict keys incl.
`LauncherSlot`, `Usages0 ≥ 1`), SLOTITEM-4 (global id resolves; emptied slot contrasts; `99999`
logs and answers null).

## 2026-12-07 — r2081: the message pane's background law, and what one dead binding hid

`FA-37`…`FA-41`. The round started as a census name (`getBackgroundSprite`, 4 sites) and ended with
five defects, because the name was the visible end of a chain: the GUI scripts called an invented
seam, that seam had no upstream law, the binding it should have used had no camel counterpart, the
gradient table behind one of its branches was missing, and the sprite copy it recoloured shared its
format object with the cached sprite.

1. **The law (`FA-37`).** `MWinBG` (`MessageWindow.py:85–122`) asks two _bindings_:
   `GemRB.HasResource(bg, RES_MOS)` (`:108`) and `GemRB.GetSprite(bg, -1, 0, 0, 1)["h"]` (`:118`).
   The port read `svc.getBackgroundSprite(name)`, a name no facade defines, so on a real boot
   `setMWSize` threw a `TypeError` and the pane never resized; the `TextScreen` pair
   (`TextScreen.py:116,119`) is the picture half of the same law — `SetBackground`/`SetPicture`
   resolve their argument through `SpriteFromPy` (`GUIScript.cpp:2252–2263`, `:3380–3395`).
   Both script modules now read the binding names, and the two picture paths go through the ported
   `spriteFromPy`/`viewSetBackground`. This is the r2078 lesson again: the upstream spelling is the
   contract, and the census only sees the names that have no seam at all.

2. **`GetSprite` was half a port (`FA-38`).** Upstream (`GUIScript.cpp:3519–3563`) tries the BAM
   factory, then `SpriteFromPy` — which is what makes a MOS background a picture at all — and its
   fifth argument answers the _image's_ dimensions instead of the picture (`:3533–3541`), the only
   way `MessageWindow.py:118` can size the pane. Neither existed, and the `palidx >= 0` branch was a
   logged no-op. `spriteFromPy` gained upstream's `Size*` out-parameter (only the ImageMgr branch
   fills it, `PythonConversions.cpp:94–107`) and `getSprite` now reproduces the whole body, with
   `applyGradient` shared with `setBAM`.

3. **The binding had no seam (`FA-39`, `FA-40`).** `PY_BINDINGS.GetSprite: "getSprite"` resolves
   through `callAlias`' `fn.apply(svc, args)`, and the facade never defined `getSprite`, so every
   `GemRB.GetSprite` call from a script logged "the facade has no 'getSprite' seam; the call does
   nothing" and returned undefined. The same shape on `getPalette16`: `setBAM`'s Forma palette and
   the new gradient both read it, the facade did not define it (it lived on the fx bag), so both
   skipped the recolour with no log. Both seams are now on the GUI-script facade, and — the trap
   r2080 recorded — **as methods**, because `callAlias` applies the script's arguments onto the
   facade.

4. **`Sprite2D.copy` shared its format (`FA-41`).** Upstream's copy constructor takes `obj.format` by
   value (`Sprite2D.cpp:45–49`), so a copy owns its own `PixelFormat` and `SetPalette` on it cannot
   reach the source (`:100–112`). The port passed `this.format` by reference, so
   `sprite.copy(); copy.setPalette(...)` — exactly the gradient pattern — rewrote the **cached**
   sprite's palette in place and every later draw of that BAM used it. `PixelFormat.copy()` now
   exists (every field by value, the palette Holder shared, as C++'s `Holder<Palette>` is) and
   `Sprite2D.copy()` uses it, carrying upstream's `freePixels = false`.

Pins: `r2081-messagewindow-background.test.js` — MWBG-1 (a MOS is a picture, and the size flag
answers its height), MWBG-2 (`RES_MOS` vs `RES_BAM`), MWBG-3 (the `GetSprite` binding resolves),
MWBG-4 (SetMWSize takes the pane height from the size dict at both expansions), MWBG-5 (entries
4..15 of a copy take the gradient, and a snapshot proves the cached source kept its own), MWBG-6
(`SetBackground(resref)` → `SpriteFromPy`, `None` clears). Suite 8042 passed / 0 failed / 211
skipped. Census 43 → 42 names, 109 → 105 sites.

## 2026-12-07 — r2082: the HUD's panes and help text are view aliases, and the port held them as properties

`FA-42`/`FA-43`. Six census names, one shape: `optionsWin`, `portraitWin`, `actionsWin`,
`helpControl`, `pack`, `onPaneChange` — 33 reads that the port invented where upstream calls
`GemRB.GetView`, `GUICommon.GetWindowPack` or nothing at all.

**The panes.** `MessageWindow.py` does not receive the HUD's side panes; `OnLoad` _creates_ them
(`:44–63`: LoadWindow 25 or 0 for the options pane, `PortraitWindow.OpenPortraitWindow`, LoadWindow 3)
and every later use is an alias read: `ToggleMenuWindow` (`:81–82`), `ToggleWindowMinimize`'s
`key == GemRB.GetView("OPTWIN").ID` (`:144` — ids, not object identity),
`ToggleActionbarClock`'s `actwin.GetControl(62)` (`:148–152`), and `UpdateControlStatus`'s two
minimize flags (`:222–225`). The port read `svc.optionsWin`/`portraitWin`/`actionsWin`, none of which
any facade defines, so the side panes never minimized and the clock never toggled.

Decision: the panes reach the binder as its third argument — the port's honest stand-in for the
windows upstream builds itself, because the host mounts the CHU HUD today (`apps/game/gui-window.js`
and every harness). Everything _after_ binding reads the alias, so a pane the tree registered itself
works whether or not the binder was told about it; the bound pane is only the fallback for a tree
whose alias is not up yet. The host's repaint hook (`onPaneChange`) moved into that same argument:
it is a view concern, not a facade member, and rule 14 keeps it out of the engine's namespace.

**The help text.** Each options page's first statement after `LoadWindow` is
`GUIOPTControls.OptHelpText(<textarea id>, <default strref>)` (`GUIOPT.py:138,214,248,300,349,386`),
which writes the default _and_ aliases the textarea `OPTHELP` (`GUIOPTControls.py:139`); the helpers
and the sub-pages then find it with `GetView("OPTHELP")` (`:36`, `:88`, `:159`). The port skipped the
registration and threaded the bare control id through a `{...svc, helpControl: N}` bag, so a page
opened through `GUIOPT.js` had no alias at all — exactly the mechanism whose absence also hid
`FA-37`'s `GetSprite`. The six pages now call `optHelpText` at upstream's own lines and the helpers
read the alias.

`pack` went the same way: it is `GUICommon.GetWindowPack()` (`MessageWindow.py:88–90`), the facade's
`getWindowPack` seam, and the MWinBG retry names its fallback pack as an argument (upstream's second
positional), never as a facade property.

Pins: `r2082-window-alias-globals.test.js` — WIN-1 (OPTWIN minimize → the ACTWIN clock through the
alias, then `GS_PORTRAITPANE` minimizing PORTWIN on init), WIN-2 (`ToggleMenuWindow`), WIN-3
(`optHelpText` registers OPTHELP, and the buddy label's click writes through it). Suite 8045
passed / 0 failed / 211 skipped. Census 42 → 36 names, 105 → 72 sites.

## 2026-12-07 — r2084: the version label, and the upstream name that does not exist

`FA-45`. The tested surface is small and the finding is upstream's: `GemRB.Version` does not exist.

The GUIScript module registers exactly one version constant, `GEMRB_VERSION`
(`PyModule_AddStringConstant(pGemRB, "GEMRB_VERSION", GEMRB_STRING)`, `GUIScript.cpp:13204`), whose
value is `"GemRB v" VERSION_GEMRB` (`InterfaceConfig.h:18–20`). Every script that shows the engine
version reads `GemRB.Version` instead — `bg2/Start.py:46,82,148`, `Start2.py:43`, `StartOpt.py:26`,
`GUIOPT.py:75`, `pst/Start.py:33`, `iwd2/Start.py:56`, `iwd2/Options.py:26` — so upstream raises
`AttributeError` at that line: the labels stay at whatever the CHU authored, and on PST's `OnLoad`
the rest of the function never runs. The port had invented a `svc.version` and filled the label with
`""`, which is neither upstream's value nor its behaviour.

Decision: publish the constant that exists. `core/InterfaceConfig.js` gains `VERSION_GEMRB`
(`"0.9.5-git"` — the stamp of the pinned `_blobs_/gemrb-master`, the canonical home for
`InterfaceConfig.h`) and `GEMRB_VERSION = "GemRB v" + VERSION_GEMRB`; the GUI facade carries
`GEMRB_VERSION` as the module-level constant `GUIScript.cpp:13204` publishes, and the eight sites
read it. `GEMRB_STRING` stays the bare name, because the port's window-title law compares against it
(`Interface.cpp:1546–1553`) and only the version label wants the stamp.

**Deviation, recorded here and in `found-issues.md` (`FA-45`):** upstream's label is empty because of
the typo; the port's shows `GemRB v0.9.5-git`. That is the one place this sweep chooses the constant
over the script's spelling, on the grounds that the constant is what upstream _publishes_ for exactly
this purpose (its doc name says `GEMRB_VERSION`, its callers all want the version) and that a dead
label is a bug rather than a behaviour worth preserving. No other name in this family got such a
licence: the rest were renamed to the binding they should have used.

Pins: `r2084-gemrb-version.test.js` — VER-1 (the constant's value and the bare `GEMRB_STRING`),
VER-2 (the booted facade publishes `GEMRB_VERSION` and no `version`), VER-3 (`addVersionLabel` writes
it into the `0x0fff0000` label, and an empty facade leaves the label empty rather than writing
"undefined"). Suite 8048 passed / 0 failed / 211 skipped. Census 36 → 35 names, 72 → 64 sites.

## 2026-12-07 — the camera that walked off the map: JS references where C++ copies

Live-play report: during a fight the camera jumped to a random spot and the map stayed black
until a portrait click re-centred it. It is not a host bug — the engine was writing the
invalid sentinel into its own viewport.

`GlobalTimer` keeps three views of the camera while panning and shaking it, and GemRB stores
all three **by value** (`GlobalTimer.cpp`): `currentVP = gc->Viewport()` (`:46`, `:104`,
`:266`), `goal = gc->Viewport().origin` (`:88`), and `Point shakeP = gc->Viewport().origin`
(`:99`). The port assigned the live `Region` and its live `origin` `Point` instead, so `goal`
was an alias of the camera position rather than a snapshot of it. From there the failure is
mechanical: `DoStep` pans by calling `MoveViewportTo(currentVP.origin, false)`, which for an
already-current position returns false (`GameControl.cpp:1733`), and that limb refreshes
`goal`. The next `DoStep` finds nothing to move, takes the `!ViewportIsMoving()` early return
and runs `goal.Invalidate()` (`:64`) — straight into the camera, `(-1,-1)`, an off-map origin
the world raster draws as black.

The reachable trigger is ordinary combat: a critical hit sets `attackProjectile.Shake = 10`
(`Actor.cpp:11762`) and the projectile payload calls `SetScreenShake(Point(Shake, Shake),
Shake)` (`Projectile.cpp:413–416`), whose shake ticks enter exactly that limb. The shake also
mutated the live origin object (`shakeP.x += rnd.x`) instead of a copy, so it moved the camera
outside `MoveViewportUnlockedTo` — no listener-position update, and `currentVP` stopped
snapshotting anything.

The fix restores the value semantics at the four sites (a `snapshotViewport` helper for the
Region copies; fresh `Point`s for the goal and the shake point) and records why in the code,
because the same shape recurs anywhere a C++ getter returns by value and JS returns an
object reference.

Verified in the real host (`?game=/game&debug=1&area=AR0300`, three real mephits with their
BCS scripts): before the fix the camera sat at `(-1,-1)` from the first crit and the map was
black; after it, the shake fires 18 times through `moveViewportUnlockedTo`, jitters ±10 px
and returns to exactly its pre-shake origin, with two mephit deaths rendering normally.

Pinned by `globaltimer-viewport-aliasing.test.js` (5): the shake leaves the camera inside its
pre-shake neighbourhood and never `(-1,-1)`; `goal`, `currentVP` and `currentVP.origin` are
copies, never the live objects; a pan the control cannot reach (the clamped limb) does not let
`goal.Invalidate()` touch the camera; the shake point is not the live origin; and
`SetMoveViewPort` centres on the _snapshot_ size.

## 2026-12-07 — r2085: the inventory repaint is a host seam, not a facade member

`FA-46`. Seven `svc.refresh` calls in `InventoryCommon.js` — after a drop to the ground, to a party
member, to the paperdoll, into a bag, after an auto-identify and after the quick-item dialog — read a
name no script owner defines, so on a real boot every one of them was `undefined`: the page kept
showing the pile it had before the drop.

Upstream has nothing to rename them to. `GemRB` owns no `Refresh`; the HUD is refreshed by
`Interface::HandleEvents`' `EF_*` flags (`Interface.cpp:716–805` — `EF_PORTRAIT` runs
`PortraitWindow.UpdatePortraitWindow`, `EF_ACTION` runs `ActionsWindow.UpdateActionsWindow`) and every
window is redrawn from `Interface::DrawWindows` each frame, which is why `InventoryCommon.py`'s
handlers simply `return` after `DropDraggedItem` (`:45–62`, `:64–78`, `:161–171`). The port's interim
CHU/DOM layer has no frame to be redrawn on, so it does need telling.

Decision: the telling is a **module-level host seam**, `setInventoryRefreshHandler(handler)` — the
same shape as `GUICommonWindows`' `setSelectionChangeHandler`, which is the established pattern for
"the engine did something the interim view must repaint". `apps/game` registers the WIN_INV repaint
where it builds its services, and the GUIINV harness registers its own; the seven sites call a local
`refreshPage()`. With nobody registered the call is a one-time warning (rule 12) and nothing else —
never a silent no-op, never a crash.

Rule 13's order is respected: the mechanism upstream has (event flags + per-frame drawing) stays the
engine's; the seam exists only at the platform boundary the interim host genuinely cannot cross, and
it lives outside the engine's facade namespace so no future script mistakes it for a binding.

Pins: `r2085-inventory-refresh-handler.test.js` — REFRESH-1 (a drop onto a party member runs the
installed repaint), REFRESH-2 (a non-party target returns before it, `:164–165`), REFRESH-3 (no
handler is a logged no-op; re-installing re-arms it), REFRESH-4 (a throwing `refresh` getter proves
the drop path never reads the old name). Suite 8057 passed / 0 failed / 211 skipped. Census
35 → 34 names, 64 → 57 sites.

## 2026-12-07 · r2086 — the campaign exit belongs to the engine, and the host reload was a stand-in

The r2066 facade census listed `returnToStart` among the names a GUI script reads and the facade
never defines. Reading it upstream flips the finding: there is no helper to name. `GUIOPT.py:475–476`,
`GUISAVE.py:315–317` and `GUIWORLD.py:144–147` each inline the same two calls, in this order:

```python
GemRB.QuitGame ()
GemRB.SetNextScript ("Start")
```

`QuitGame` assigns `QuitFlag = QF_QUITGAME` (`GUIScript.cpp:377–381`). The next `HandleFlags` sees
`QF_QUITGAME | QF_EXITGAME`, closes every window first (the close handlers still need `game` and
`gamectrl` alive), runs `Interface::QuitGame(exit=false)` and then, for the whole
`QUITGAME|EXITGAME|LOADGAME|ENTERGAME` set, removes the game control, hides the game window, resets
the `GlobalTimer` and clears `QF_QUITGAME` (`Interface.cpp:821–838`). In the same pass
`QF_CHANGESCRIPT` is consumed to `LoadScript(nextScript)` + `RunFunction(nextScript, "OnLoad")`
(`:889–893`). `Start` is the campaign chooser, so the pair takes the player back to the start screen
_inside this process_ — nothing about it needs a host to "go back".

The port had that pair, but as the fallback: `returnToStart` first asked `svc.returnToStart`, and
`apps/game` always supplied it (`returnToCampaign` = delete the URL params + `location.assign`). So
on the real host the engine's exit never ran, and the host owned a decision the engine already makes
— rule 13's exact shape (a host stand-in in front of an upstream mechanism, with the stand-in
chosen first).

Decision: the helper is the pair, unconditionally. The host members are deleted
(`hostWindowServices.returnToStart`, `main.js`'s `onQuitGame` wiring), and the rule-12 refusal stays
for a facade that lacks either call — a broken boot should say so, not throw. `returnToCampaign`
survives where it belongs: the campaign button's own navigation.

Not done here, deliberately: the host's `openLoadWindow` member (`GUIOPT.js:90`, `GUIWORLD.js:202`)
is the same family — upstream's `LoadGamePress` is a bare `GemRB.SetNextScript ("GUILOAD")`
(`GUIOPT.py:454–456`) and `LoadPress` is `QuitGame` + that (`GUIWORLD.py:149–152`) — but removing it
moves the load list from a host-built window to the engine's `CHANGESCRIPT` pump, which also retires
`GUILOAD.openLoadWindow`'s `afterGameOver` parameter (`GUILOAD.py:22–67` has neither the flag nor the
modal). That is its own round, with its own host-test re-pin, and it stays on the census.

Pins: `r2086-exit-pair.test.js` (EXIT-1 order, EXIT-2 `QuitPress`, EXIT-3 the logged refusal,
EXIT-4 a source guard against either host member returning); `r1881-guicommonwindows-tail.test.js`
rewritten — a throwing `returnToStart` getter proves the seam is never read. The host's
`hud-entergame.test.js` now asserts the engine's `nextScript` (`Interface.h:344`) instead of counting
a host callback. Census 34 → 33 names, 57 → 55 sites.
